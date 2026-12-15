import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import type { SessionTranscriptItem } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

// An agent thread sets these; with them the catalog store refuses to write.
delete process.env.PI_GUI_PROCESS_ROLE;
delete process.env.PI_GUI_RUNTIME_CONFIG;

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

function reply(model: Parameters<StreamFunction>[0], text: string) {
  const stream = createAssistantMessageEventStream();
  const message: AssistantMessage = {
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
  };
  stream.push({ type: "start", partial: { ...message, content: [] } });
  stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
  stream.push({ type: "done", reason: "stop", message });
  return stream;
}

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-sent-from-"));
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
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: [], compaction: { enabled: false }, cacheWarming: "off" }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "sent-from-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: [{ id: "scripted", input: ["text"], contextWindow: 128000, maxTokens: 4096 }],
        },
      },
    }),
  );
  const makeDriver = (streamFunction: StreamFunction) => {
    return new PiSdkDriver({
      agentDir,
      catalogFilePath: join(root, "catalogs.json"),
      createAgentSessionRuntimeImpl: async (runtimeOptions) => {
        const runtime = await createAgentSessionRuntimeWithNpmFallback(runtimeOptions);
        runtime.session.agent.streamFunction = streamFunction;
        return runtime;
      },
    });
  };
  return { cwd, makeDriver };
}

const markOf = (items: readonly SessionTranscriptItem[]) =>
  items.flatMap((item) =>
    item.kind === "message" && item.role === "user" ? [[item.text, item.sentFrom]] : [],
  );

await test("a phone message keeps its mark after the session file is reopened", async (t) => {
  const { cwd, makeDriver } = await setup(t);
  const contexts: string[] = [];
  let calls = 0;
  let releaseHeld!: () => void;
  const held = new Promise<void>((resolve) => {
    releaseHeld = resolve;
  });
  let modelStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    modelStarted = resolve;
  });
  const stream: StreamFunction = (model, context) => {
    calls += 1;
    contexts.push(JSON.stringify(context));
    const text = `reply ${calls}`;
    if (calls === 3) {
      const out = createAssistantMessageEventStream();
      modelStarted();
      void held.then(() => {
        const next = reply(model, text);
        void (async () => {
          for await (const event of next) out.push(event);
        })();
      });
      return out;
    }
    return reply(model, text);
  };
  const driver = makeDriver(stream);
  const { ref } = await driver.createSession(
    { workspaceId: "sent-from-workspace", path: cwd },
    { initialModel: { provider: "sent-from-test", modelId: "scripted" } },
  );
  const idle = async (text: string, extra: object = {}) => {
    const done = new Promise<void>((resolve) => {
      const off = driver.subscribe(ref, (event) => {
        if (event.type === "runCompleted") {
          off();
          resolve();
        }
      });
    });
    await driver.sendUserMessage(ref, { text, ...extra });
    await done;
  };

  await idle("phone idle", { sentFrom: "phone" });
  await idle("desk idle");

  const finished = new Promise<void>((resolve) => {
    const off = driver.subscribe(ref, (event) => {
      if (event.type === "runCompleted") {
        off();
        resolve();
      }
    });
  });
  const hold = driver.sendUserMessage(ref, { text: "desk hold" });
  await started;
  await driver.sendUserMessage(ref, { text: "phone steer", deliverAs: "steer", sentFrom: "phone" });
  await driver.sendUserMessage(ref, { text: "desk follow", deliverAs: "followUp" });
  releaseHeld();
  await hold;
  await finished;

  const expected = [
    ["phone idle", "phone"],
    ["desk idle", undefined],
    ["desk hold", undefined],
    ["phone steer", "phone"],
    ["desk follow", undefined],
  ];
  assert.deepEqual(markOf(await driver.getTranscript(ref)), expected);
  assert.ok(calls >= 5, `the model saw ${calls} requests`);
  for (const context of contexts) {
    assert.ok(!context.includes("pi-gui.sent-from"), "the mark reached the model");
    assert.ok(!context.includes('"device"'), "the mark's payload reached the model");
  }

  const reopened = makeDriver((model) => reply(model, "unused"));
  const reopenedTranscript = await reopened.getTranscript(ref);
  assert.deepEqual(markOf(reopenedTranscript), expected);
  await driver.closeSession(ref);
});
