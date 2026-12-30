import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import { SessionManager, type AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

const EXTENSION = `export default function (pi) {
  let target;
  pi.registerCommand("back", {
    handler: async (_args, ctx) => {
      target = ctx.sessionManager.getEntries().find((e) => e.message?.role === "assistant").id;
      await ctx.navigateTree(target);
    },
  });
  pi.on("session_tree", async () => {
    pi.sendUserMessage("from the handler");
    await globalThis.branchSwitchReplyStarted;
  });
}`;

await test("a reply started by a session_tree handler keeps its first words", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-switch-reply-"));
  const agentDir = join(root, "agent");
  const cwd = join(root, "workspace");
  await mkdir(join(agentDir, "extensions"), { recursive: true });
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
  await writeFile(join(agentDir, "extensions", "back.js"), EXTENSION);
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: [], compaction: { enabled: false }, cacheWarming: "off" }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "switch-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: [{ id: "scripted", input: ["text"], contextWindow: 128000, maxTokens: 4096 }],
        },
      },
    }),
  );

  // The reply to the handler's message stops after its first words until the switch is done.
  let replyStarted!: () => void;
  (globalThis as Record<string, unknown>).branchSwitchReplyStarted = new Promise<void>(
    (resolve) => {
      replyStarted = resolve;
    },
  );
  let finishReply!: () => void;
  const replyFinished = new Promise<void>((resolve) => {
    finishReply = resolve;
  });
  let calls = 0;
  const streamFunction: StreamFunction = (model) => {
    const stream = createAssistantMessageEventStream();
    const message = (text: string): AssistantMessage => ({
      role: "assistant",
      content: [{ type: "text", text }],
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
    });
    const push = (delta: string, sofar: string) =>
      stream.push({ type: "text_delta", contentIndex: 0, delta, partial: message(sofar) });
    calls += 1;
    stream.push({ type: "start", partial: { ...message(""), content: [] } });
    stream.push({ type: "text_start", contentIndex: 0, partial: message("") });
    if (calls < 3) {
      const text = `answer ${calls}`;
      push(text, text);
      stream.push({ type: "done", reason: "stop", message: message(text) });
    } else {
      push("first ", "first ");
      void replyFinished.then(() => {
        push("second", "first second");
        stream.push({ type: "done", reason: "stop", message: message("first second") });
      }, assert.fail);
    }
    return stream;
  };

  let runtime!: AgentSessionRuntime;
  const driver = new PiSdkDriver({
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (options) => {
      runtime = await createAgentSessionRuntimeWithNpmFallback(options);
      runtime.session.agent.streamFunction = streamFunction;
      return runtime;
    },
  });
  const ref = (
    await driver.createSession(
      { workspaceId: "switch", path: cwd, displayName: "Switch" },
      { initialModel: { provider: "switch-test", modelId: "scripted" } },
    )
  ).ref;
  t.after(() => driver.closeSession(ref));

  // What the window shows, built the way the app builds it: a transcript replaces the rows and
  // forgets which row a reply is writing to; a delta adds to that row or starts one.
  let rows: string[] = [];
  let writing: number | undefined;
  let ended: () => void = () => undefined;
  const nextRunEnd = () =>
    new Promise<void>((resolve) => {
      ended = resolve;
    });
  let watching = false;
  driver.subscribe(ref, (event: SessionDriverEvent) => {
    if (event.type === "runCompleted") {
      ended();
    } else if (!watching) {
      return;
    } else if (event.type === "sessionUpdated" && event.transcript) {
      rows = event.transcript.flatMap((item) => (item.kind === "message" ? [item.text] : []));
      writing = undefined;
    } else if (event.type === "assistantDelta") {
      writing ??= rows.push("") - 1;
      rows[writing] += event.text;
      replyStarted();
    }
  });

  for (const text of ["one", "two"]) {
    const seeded = nextRunEnd();
    await driver.sendUserMessage(ref, { text });
    await seeded;
  }
  watching = true;
  const replied = nextRunEnd();
  await driver.sendUserMessage(ref, { text: "/back" });
  finishReply();
  await replied;

  // Whether the window shows the handler's own message is a separate, open defect.
  assert.deepEqual(
    rows.filter((row) => row !== "from the handler"),
    ["one", "answer 1", "first second"],
  );
  const manager = runtime.session.sessionManager;
  assert.deepEqual(
    SessionManager.open(manager.getSessionFile()!).buildSessionContext().messages,
    manager.buildSessionContext().messages,
    "the saved point after a handler sent a prompt",
  );
});
