import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

// An agent thread sets these; with them the catalog store refuses to write.
delete process.env.PI_GUI_PROCESS_ROLE;
delete process.env.PI_GUI_RUNTIME_CONFIG;

type Session = AgentSessionRuntime["session"];
type StreamFunction = Session["agent"]["streamFunction"];

function reply(model: Parameters<StreamFunction>[0]) {
  const stream = createAssistantMessageEventStream();
  const message: AssistantMessage = {
    role: "assistant",
    content: [{ type: "text", text: "ok" }],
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
  stream.push({ type: "text_delta", contentIndex: 0, delta: "ok", partial: message });
  stream.push({ type: "done", reason: "stop", message });
  return stream;
}

/** A driver on one thread that starts on `fast`, with `broken` refused after a moment. */
async function startThread(t: TestContext, settings: Record<string, unknown> = {}) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-pick-order-"));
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
    JSON.stringify({
      packages: [],
      compaction: { enabled: false },
      cacheWarming: "off",
      ...settings,
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "order-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: ["fast", "slow", "broken", "thinker", "tuned"].map((id) => ({
            id,
            reasoning: id === "thinker" || id === "tuned",
            input: ["text"],
            contextWindow: 128000,
            maxTokens: 4096,
          })),
        },
      },
    }),
  );
  const sessions: Session[] = [];
  const asked: string[] = [];
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (runtimeOptions) => {
      const runtime = await createAgentSessionRuntimeWithNpmFallback(runtimeOptions);
      runtime.session.agent.streamFunction = (model) => {
        asked.push(model.id);
        return reply(model);
      };
      sessions.push(runtime.session);
      return runtime;
    },
  });
  const { ref } = await driver.createSession(
    { workspaceId: "order-workspace", path: cwd },
    { initialModel: { provider: "order-test", modelId: "fast" } },
  );
  const session = sessions[0]!;
  const runtime = session.modelRuntime;
  const getAuth = runtime.getAuth.bind(runtime);
  runtime.getAuth = (async (model: { id: string }) => {
    if (model.id === "broken") {
      await new Promise((resolve) => setTimeout(resolve, 100));
      throw new Error("broken credentials");
    }
    if (model.id === "slow") await new Promise((resolve) => setTimeout(resolve, 300));
    return getAuth(model as never);
  }) as typeof runtime.getAuth;

  const completed = () =>
    new Promise<void>((resolve) => {
      const off = driver.subscribe(ref, (event) => {
        if (event.type === "runCompleted") {
          off();
          resolve();
        }
      });
    });
  const model = (modelId: string) => ({ provider: "order-test", modelId });
  return { driver, ref, session, asked, completed, model };
}

await test("picks apply in order and a message waits for the picks before it", async (t) => {
  const { driver, ref, session, asked, completed, model } = await startThread(t);
  const pick = (modelId: string) => driver.setSessionModel(ref, model(modelId));

  await Promise.all([pick("slow"), pick("fast")]);
  assert.equal(session.model?.id, "fast");

  let done = completed();
  const picked = pick("slow");
  const sent = driver.sendUserMessage(ref, { text: "one" });
  const later = pick("fast");
  await Promise.all([picked, sent, later]);
  await done;
  assert.deepEqual(asked, ["slow"]);
  assert.equal(session.model?.id, "fast");

  done = completed();
  const failed = assert.rejects(pick("broken"), /broken credentials/);
  await driver.sendUserMessage(ref, { text: "two" });
  await failed;
  await done;
  assert.deepEqual(asked, ["slow", "fast"]);
  await driver.closeSession(ref);
});

await test("a fallback is part of its pick, so a later pick and message come after it", async (t) => {
  const { driver, ref, session, asked, completed, model } = await startThread(t);
  const done = completed();
  const first = driver.setSessionModel(ref, model("broken"), { fallbacks: [model("slow")] });
  const later = driver.setSessionModel(ref, model("fast"));
  const sent = driver.sendUserMessage(ref, { text: "one" });
  const [config] = await Promise.all([first, later, sent]);
  await done;
  assert.equal(config.modelId, "slow");
  assert.deepEqual(asked, ["fast"]);
  assert.equal(session.model?.id, "fast");
  await driver.closeSession(ref);
});

await test("a pick sets the model and the effort together, or neither", async (t) => {
  const { driver, ref, session, model } = await startThread(t);
  await driver.setSessionModel(ref, model("thinker"), { thinkingLevel: "low" });
  assert.equal(session.thinkingLevel, "low");

  await assert.rejects(
    driver.setSessionModel(ref, model("broken"), {
      fallbacks: [model("broken")],
      thinkingLevel: "high",
    }),
    /broken credentials/,
  );
  assert.equal(session.model?.id, "thinker");
  assert.equal(session.thinkingLevel, "low");
  await driver.closeSession(ref);
});

await test("the effort call returns the level it really set", async (t) => {
  const { driver, ref, model } = await startThread(t, {
    modelThinkingLevels: { "order-test/tuned": "high" },
  });
  await driver.setSessionModel(ref, model("thinker"));
  assert.equal(await driver.setSessionThinkingLevel(ref, "xhigh"), "high");
  await driver.setSessionThinkingLevel(ref, "low");
  assert.equal(await driver.setSessionThinkingLevel(ref, undefined), "medium");
  await driver.setSessionModel(ref, model("tuned"), { thinkingLevel: "low" });
  assert.equal(await driver.setSessionThinkingLevel(ref, undefined), "high");
  await driver.closeSession(ref);
});
