import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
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

await test("picks apply in order and a message waits for the picks before it", async (t) => {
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
    JSON.stringify({ packages: [], compaction: { enabled: false }, cacheWarming: "off" }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "order-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: ["fast", "slow", "broken"].map((id) => ({
            id,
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
    if (model.id === "broken") throw new Error("broken credentials");
    if (model.id === "slow") await new Promise((resolve) => setTimeout(resolve, 300));
    return getAuth(model as never);
  }) as typeof runtime.getAuth;

  const pick = (modelId: string) =>
    driver.setSessionModel(ref, { provider: "order-test", modelId });
  const completed = () =>
    new Promise<void>((resolve) => {
      const off = driver.subscribe(ref, (event) => {
        if (event.type === "runCompleted") {
          off();
          resolve();
        }
      });
    });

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
