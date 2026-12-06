import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent, SessionTranscriptShell } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

/** While set, model calls wait for it, so a test can queue messages during a running turn. */
let modelGate: Promise<void> | undefined;
/** What each model request carried, as text, in request order. */
const modelRequests: string[] = [];

function messageText(message: { readonly content?: unknown }): string {
  const { content } = message;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return (content as readonly unknown[])
    .map((part) =>
      typeof part === "object" && part !== null && "text" in part ? String(part.text) : "",
    )
    .join("");
}

const streamFunction: StreamFunction = (model, context) => {
  modelRequests.push(context.messages.map((message) => messageText(message)).join("\n"));
  const stream = createAssistantMessageEventStream();
  const message: AssistantMessage = {
    role: "assistant",
    content: [{ type: "text", text: "ANSWER" }],
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: {
      input: 1,
      output: 1,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 2,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    stopReason: "stop",
    timestamp: Date.now(),
  };
  (modelGate ?? Promise.resolve())
    .then(() =>
      setTimeout(() => {
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "done", reason: "stop", message });
      }, 10),
    )
    .catch(() => undefined);
  return stream;
};

async function setUp(t: TestContext, extensionFactories: ExtensionFactory[] = []) {
  modelRequests.length = 0;
  const root = await mkdtemp(join(tmpdir(), "pi-gui-shell-commands-"));
  const agentDir = join(root, "agent");
  const cwd = join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(cwd);
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  });
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("This test must never use the network");
  });
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: [], compaction: { enabled: false }, cacheWarming: "off" }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "shell-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: [{ id: "scripted", input: ["text"], contextWindow: 128000, maxTokens: 4096 }],
        },
      },
    }),
  );

  let runtime!: AgentSessionRuntime;
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (runtimeOptions) => {
      runtime = await createAgentSessionRuntimeWithNpmFallback({
        ...runtimeOptions,
        tools: [],
        resourceLoaderOptions: {
          ...runtimeOptions.resourceLoaderOptions,
          extensionFactories: [
            ...(runtimeOptions.resourceLoaderOptions?.extensionFactories ?? []),
            ...extensionFactories,
          ],
        },
      });
      runtime.session.agent.streamFunction = streamFunction;
      return runtime;
    },
  });
  const { ref } = await driver.createSession(
    { workspaceId: "shell-workspace", path: cwd },
    { initialModel: { provider: "shell-test", modelId: "scripted" } },
  );

  const events: SessionDriverEvent[] = [];
  let lastSnapshot: Extract<SessionDriverEvent, { type: "sessionUpdated" }>["snapshot"] | undefined;
  const unsubscribe = driver.subscribe(ref, async (event) => {
    events.push(event);
    if (event.type === "sessionUpdated") lastSnapshot = event.snapshot;
  });
  t.after(async () => {
    unsubscribe();
    await driver.closeSession(ref);
  });

  const count = (type: SessionDriverEvent["type"]) =>
    events.filter((event) => event.type === type).length;
  return {
    driver,
    ref,
    cwd,
    runtime: () => runtime,
    events,
    lastSnapshot: () => lastSnapshot,
    queue: (...texts: string[]) => {
      const now = new Date().toISOString();
      return driver.replaceQueuedMessages(
        ref,
        texts.map((text, index) => ({
          id: `${text}#${texts.slice(0, index).filter((other) => other === text).length}`,
          mode: "followUp" as const,
          text,
          createdAt: now,
          updatedAt: now,
        })),
      );
    },
    async waitForRuns(runs: number) {
      const deadline = Date.now() + 5_000;
      while (count("runCompleted") < runs && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      await runtime.session.waitForIdle();
      // Anything still on its way would show here.
      await new Promise((resolve) => setTimeout(resolve, 100));
    },
    /** The driver tells listeners in the background, so the last idle update can trail a send. */
    async whenListenersIdle() {
      const deadline = Date.now() + 5_000;
      while (lastSnapshot?.status !== "idle" && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    },
    async shellItems(): Promise<SessionTranscriptShell[]> {
      const transcript = await driver.getTranscript(ref);
      return transcript.flatMap((item) => (item.kind === "shell" ? [item] : []));
    },
    sequence: () =>
      runtime.session.messages.flatMap((message) =>
        message.role === "user"
          ? [messageText(message)]
          : message.role === "assistant"
            ? ["-"]
            : message.role === "bashExecution"
              ? [`$ ${message.command}`]
              : [],
      ),
  };
}

await test("a user_bash extension result replaces local execution", async (t) => {
  const app = await setUp(t, [
    (pi) => {
      pi.on("user_bash", () => ({
        result: { output: "from-extension", exitCode: 0, cancelled: false, truncated: false },
      }));
    },
  ]);

  await app.driver.sendUserMessage(app.ref, { text: "!touch should-not-exist" });

  assert.equal(existsSync(join(app.cwd, "should-not-exist")), false, "nothing ran locally");
  const items = await app.shellItems();
  assert.equal(items.length, 1);
  assert.equal(items[0]?.command, "touch should-not-exist");
  assert.equal(items[0]?.output, "from-extension");
  assert.equal(items[0]?.status, "done");
  assert.equal(modelRequests.length, 0, "no request reaches the model");
  await app.whenListenersIdle();
  assert.equal(app.lastSnapshot()?.status, "idle");
});

await test("user_bash extension operations run the command", async (t) => {
  const app = await setUp(t, [
    (pi) => {
      pi.on("user_bash", () => ({
        operations: {
          exec: async (_command, _cwd, { onData }) => {
            onData(Buffer.from("via-operations"));
            return { exitCode: 0 };
          },
        },
      }));
    },
  ]);

  await app.driver.sendUserMessage(app.ref, { text: "!echo local" });

  const items = await app.shellItems();
  assert.equal(items.length, 1);
  assert.equal(items[0]?.command, "echo local");
  assert.equal(items[0]?.output, "via-operations");
  assert.equal(items[0]?.exitCode, 0);
  assert.equal(modelRequests.length, 0, "no request reaches the model");
});

await test("a queued shell command runs after the turn and before the follow-up behind it", async (t) => {
  const app = await setUp(t);
  let openModel!: () => void;
  modelGate = new Promise<void>((resolve) => {
    openModel = resolve;
  });
  t.after(() => {
    modelGate = undefined;
  });
  const sent = app.driver.sendUserMessage(app.ref, { text: "first" });
  while (!app.runtime().session.isStreaming) await new Promise((resolve) => setTimeout(resolve, 5));

  await app.queue("!echo queued-marker", "after");
  assert.deepEqual(
    (app.lastSnapshot()?.queuedMessages ?? []).map((message) => message.text),
    ["!echo queued-marker", "after"],
  );
  assert.equal(
    app.runtime().session.pendingMessageCount,
    0,
    "a shell command and what follows it stay out of pi's queue",
  );
  assert.equal((await app.shellItems()).length, 0, "nothing runs while the turn is running");

  modelGate = undefined;
  openModel();
  await sent;
  await app.waitForRuns(2);

  assert.deepEqual(app.sequence(), ["first", "-", "$ echo queued-marker", "after", "-"]);
  assert.equal(modelRequests.length, 2);
  assert.match(modelRequests[1] ?? "", /queued-marker/, "the follow-up's request has the output");
  const items = await app.shellItems();
  assert.equal(items.length, 1);
  assert.equal(items[0]?.output.trim(), "queued-marker");
  assert.deepEqual(app.lastSnapshot()?.queuedMessages ?? [], []);
  assert.equal(app.lastSnapshot()?.status, "idle");
});
