import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

/** While set, model calls wait for it, so a test can queue messages during a running turn. */
let modelGate: Promise<void> | undefined;
/** Set once a model call began: the run is past its start. */
let modelStarted = false;

const streamFunction: StreamFunction = (model, _context, options) => {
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
  modelStarted = true;
  let ended = false;
  stream.push({ type: "start", partial: { ...message, content: [] } });
  options?.signal?.addEventListener("abort", () => {
    if (ended) return;
    ended = true;
    stream.push({ type: "error", reason: "aborted", error: { ...message, stopReason: "aborted" } });
  });
  (modelGate ?? Promise.resolve())
    .then(() => {
      if (ended) return;
      ended = true;
      stream.push({ type: "done", reason: "stop", message });
    })
    .catch(() => undefined);
  return stream;
};

async function setUp(t: TestContext, extensionFactories: ExtensionFactory[] = []) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-stop-lag-"));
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
    { workspaceId: "queue-workspace", path: cwd },
    { initialModel: { provider: "queue-test", modelId: "scripted" } },
  );

  // The driver awaits listeners, so holding one update holds every update after it: the app
  // still sees the run as running, as it does when main is slow to take events.
  let holdRunning = false;
  let runningHeldSeen!: () => void;
  const runningHeldStarted = new Promise<void>((resolve) => {
    runningHeldSeen = resolve;
  });
  let releaseRunning!: () => void;
  const runningHeld = new Promise<void>((resolve) => {
    releaseRunning = resolve;
  });
  const events: SessionDriverEvent[] = [];
  const unsubscribe = driver.subscribe(ref, async (event) => {
    events.push(event);
    if (
      holdRunning &&
      modelStarted &&
      event.type === "sessionUpdated" &&
      event.snapshot.status === "running"
    ) {
      holdRunning = false;
      runningHeldSeen();
      await runningHeld;
    }
  });
  t.after(async () => {
    unsubscribe();
    await driver.closeSession(ref);
  });

  return {
    driver,
    ref,
    events,
    /** Holds the next "running" update once a model call began; resolves when it is held. */
    holdRunning: () => {
      holdRunning = true;
      return runningHeldStarted;
    },
    releaseRunning: () => releaseRunning(),
    /** Makes catalog reads fail, so saving the session's state throws; returns the undo. */
    corruptCatalog: async () => {
      const file = join(root, "catalogs.json");
      const saved = await readFile(file, "utf8");
      await writeFile(file, "not valid JSON");
      return () => writeFile(file, saved);
    },
  };
}

await test(
  "a stopped run's earlier updates never reach the app after its idle update",
  { timeout: 20_000 },
  async (t) => {
    let openModel!: () => void;
    modelGate = new Promise<void>((resolve) => {
      openModel = resolve;
    });
    t.after(() => {
      openModel();
      modelGate = undefined;
    });
    const app = await setUp(t);
    const held = app.holdRunning();
    app.driver.sendUserMessage(app.ref, { text: "first" }).catch(() => undefined);
    await held;
    // Every update after the held one waits behind it, as when main is slow to take events.
    const stopped = app.driver.cancelCurrentRun(app.ref);
    setTimeout(app.releaseRunning, 50);
    await stopped;
    const statuses = app.events.flatMap((event) =>
      event.type === "sessionUpdated" ? [event.snapshot.status] : [],
    );
    assert.equal(statuses.at(-1), "idle", "Stop returns once the app has heard idle");
    await new Promise((resolve) => setTimeout(resolve, 200));
    const after = app.events.flatMap((event) =>
      event.type === "sessionUpdated" ? [event.snapshot.status] : [],
    );
    const firstIdle = after.indexOf("idle", after.indexOf("running"));
    assert.ok(firstIdle >= 0);
    assert.deepEqual(
      after.slice(firstIdle).filter((status) => status === "running"),
      [],
    );
  },
);

await test(
  "a stop whose idle state cannot be saved fails instead of reporting success",
  { timeout: 20_000 },
  async (t) => {
    let openModel!: () => void;
    modelGate = new Promise<void>((resolve) => {
      openModel = resolve;
    });
    t.after(() => {
      openModel();
      modelGate = undefined;
    });
    modelStarted = false;
    const app = await setUp(t);
    const held = app.holdRunning();
    app.driver.sendUserMessage(app.ref, { text: "first" }).catch(() => undefined);
    await held;
    const restoreCatalog = await app.corruptCatalog();
    const stopped = app.driver.cancelCurrentRun(app.ref);
    setTimeout(app.releaseRunning, 50);
    await assert.rejects(stopped, SyntaxError);
    // The session closes after the test; it reads the catalog again.
    await restoreCatalog();
  },
);
