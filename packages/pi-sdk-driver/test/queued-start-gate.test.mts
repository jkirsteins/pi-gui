import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import type { QueuedStartGate } from "../dist/session-supervisor.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

/** While set, model calls wait for it, so a test can queue messages during a running turn. */
let modelGate: Promise<void> | undefined;

const streamFunction: StreamFunction = (model) => {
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

async function setUp(t: TestContext, queuedStartGate: QueuedStartGate) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-queue-settle-"));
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
        "queue-test": {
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
    queuedStartGate,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (runtimeOptions) => {
      runtime = await createAgentSessionRuntimeWithNpmFallback({
        ...runtimeOptions,
        tools: [],
        resourceLoaderOptions: {
          ...runtimeOptions.resourceLoaderOptions,
          extensionFactories: [...(runtimeOptions.resourceLoaderOptions?.extensionFactories ?? [])],
        },
      });
      runtime.session.agent.streamFunction = streamFunction;
      return runtime;
    },
  });
  const { ref } = await driver.createSession(
    { workspaceId: "queue-workspace", path: cwd },
    { initialModel: { provider: "queue-test", modelId: "scripted" } },
  );

  // The driver awaits listeners, so holding the first run's completion holds every event after
  // it: the app still sees that run as running, as it does when its events lag behind pi.
  let holdCompletion = false;
  let releaseCompletion!: () => void;
  const completionHeld = new Promise<void>((resolve) => {
    releaseCompletion = resolve;
  });
  const events: SessionDriverEvent[] = [];
  let lastSnapshot: Extract<SessionDriverEvent, { type: "sessionUpdated" }>["snapshot"] | undefined;
  const unsubscribe = driver.subscribe(ref, async (event) => {
    events.push(event);
    if (event.type === "sessionUpdated") lastSnapshot = event.snapshot;
    if (holdCompletion && event.type === "runCompleted") await completionHeld;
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
    runtime: () => runtime,
    events,
    lastSnapshot: () => lastSnapshot,
    holdCompletion: () => {
      holdCompletion = true;
    },
    releaseCompletion: () => {
      holdCompletion = false;
      releaseCompletion();
    },
    queue: (...texts: string[]) => {
      const now = new Date().toISOString();
      return driver.replaceQueuedMessages(
        ref,
        texts.map((text, index) => ({
          // Stable across calls; a repeated text gets its own id.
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
    turns: () =>
      runtime.session.messages.flatMap((message) =>
        message.role === "user"
          ? [
              typeof message.content === "string"
                ? message.content
                : message.content.map((part) => ("text" in part ? part.text : "")).join(""),
            ]
          : message.role === "assistant"
            ? ["-"]
            : [],
      ),
    started: () =>
      events.flatMap((event) =>
        event.type === "queuedMessageStarted" ? [event.message.text] : [],
      ),
    count,
  };
}

function controlledGate() {
  const asked: Array<{ sessionKey: string; messageId: string }> = [];
  const resolvers: Array<() => void> = [];
  const aborted: boolean[] = [];
  const released: number[] = [];
  const gate: QueuedStartGate = {
    acquire: (request, signal) =>
      new Promise<void>((resolve, reject) => {
        asked.push({
          sessionKey: `${request.sessionRef.workspaceId}/${request.sessionRef.sessionId}`,
          messageId: request.messageId,
        });
        const index = aborted.push(false) - 1;
        resolvers.push(resolve);
        signal.addEventListener("abort", () => {
          aborted[index] = true;
          reject(new Error("aborted"));
        });
      }),
    release: () => {
      released.push(1);
    },
  };
  return { gate, asked, resolvers, aborted, released };
}

const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

await test("a queued message starts only after its slot is granted", async (t) => {
  const control = controlledGate();
  const app = await setUp(t, control.gate);

  await app.queue("Hello");
  await settle();
  assert.equal(control.asked.length, 1, "the gate is asked once");
  assert.equal(control.asked[0]?.messageId, "Hello#0");
  assert.equal(control.asked[0]?.sessionKey, `${app.ref.workspaceId}/${app.ref.sessionId}`);
  assert.deepEqual(app.turns(), [], "nothing starts before the grant");

  control.resolvers[0]?.();
  await app.waitForRuns(1);
  assert.deepEqual(app.turns(), ["Hello", "-"], "the message starts exactly once");
  assert.equal(control.asked.length, 1);

  await app.queue("Later");
  await settle();
  assert.equal(control.asked.length, 2, "the next message asks again");
  await app.queue();
  await settle();
  assert.equal(control.aborted[1], true, "the request is aborted when the queue empties");
  assert.deepEqual(app.turns(), ["Hello", "-"], "no turn starts");
  assert.equal(control.asked.length, 2, "the gate is not asked again");
});
