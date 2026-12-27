import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent, SessionRef, SessionUsageSnapshot } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

delete process.env.PI_GUI_PROCESS_ROLE;
delete process.env.PI_GUI_RUNTIME_CONFIG;

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

interface ScriptedResponse {
  readonly status: number;
  readonly headers: Record<string, string>;
}

const unified = (status: string, claim: string, overage: string) => ({
  "anthropic-ratelimit-unified-status": status,
  "anthropic-ratelimit-unified-representative-claim": claim,
  "anthropic-ratelimit-unified-overage-status": overage,
});
const A_PLAN = unified("allowed", "seven_day", "rejected");
const A_KEY = { "anthropic-ratelimit-requests-limit": "50" };
const codexWindow = (used: number, credits = "True") => ({
  "x-codex-plan-type": "prolite",
  "x-codex-primary-window-minutes": "10080",
  "x-codex-primary-used-percent": String(used),
  "x-codex-secondary-window-minutes": "0",
  "x-codex-secondary-used-percent": "0",
  "x-codex-credits-has-credits": credits,
  "x-codex-credits-unlimited": "False",
});

const CODEX_PLAN_TOKEN = [
  Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url"),
  Buffer.from(
    JSON.stringify({ "https://api.openai.com/auth": { chatgpt_account_id: "acct-test" } }),
  ).toString("base64url"),
  "sig",
].join(".");

async function setup(
  t: TestContext,
  provider: string,
  settings: Record<string, unknown> = {},
  extensionFactories: ExtensionFactory[] = [],
) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-response-billing-"));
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
    throw new Error("response billing tests must never use the network");
  });
  // Each billing type needs its own credential: a saved Anthropic API key (passed below as
  // providerApiKey) and a ChatGPT Plus/Pro plan sign-in in auth.json.
  await writeFile(
    join(agentDir, "auth.json"),
    JSON.stringify({
      "openai-codex": {
        type: "oauth",
        access: CODEX_PLAN_TOKEN,
        refresh: "refresh-unused",
        expires: Date.now() + 86_400_000,
      },
    }),
  );
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: [], cacheWarming: "off", retry: { enabled: false }, ...settings }),
  );
  const providers: Record<string, unknown> = {};
  for (const id of ["anthropic", "openai-codex", "usage-test"]) {
    providers[id] = {
      baseUrl: "http://127.0.0.1:9/never-contact",
      apiKey: "LOCAL_TEST_CANARY",
      api: "openai-completions",
      models: [{ id: "scripted", input: ["text"], contextWindow: 128000, maxTokens: 4096 }],
    };
  }
  await writeFile(join(agentDir, "models.json"), JSON.stringify({ providers }));

  const responses: ScriptedResponse[] = [];
  const transports: unknown[] = [];
  const stream: StreamFunction = (model, _context, options) => {
    transports.push((options as { transport?: unknown } | undefined)?.transport);
    const response = responses.shift();
    const out = createAssistantMessageEventStream();
    (async () => {
      if (response) await options?.onResponse?.(response, model);
      const refused = response !== undefined && response.status >= 400;
      const message: AssistantMessage = {
        role: "assistant",
        content: refused ? [] : [{ type: "text", text: "done" }],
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
        stopReason: refused ? "error" : "stop",
        ...(refused ? { errorMessage: `HTTP ${response.status}` } : {}),
        timestamp: Date.now(),
      };
      out.push({ type: "start", partial: { ...message, content: [] } });
      if (refused) out.push({ type: "error", reason: "error", error: message });
      else out.push({ type: "done", reason: "stop", message });
    })().catch((error: unknown) => console.error(error));
    return out;
  };

  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    providerApiKey: (id) => (id === "anthropic" ? "sk-ant-api03-LOCAL-TEST-CANARY" : undefined),
    createAgentSessionRuntimeImpl: async (options) => {
      const runtime = await createAgentSessionRuntimeWithNpmFallback({
        ...options,
        tools: [],
        resourceLoaderOptions: {
          ...options.resourceLoaderOptions,
          extensionFactories: [
            ...(options.resourceLoaderOptions?.extensionFactories ?? []),
            ...extensionFactories,
          ],
        },
      });
      runtime.session.agent.streamFunction = stream;
      return runtime;
    },
  });
  const opened = await driver.createSession(
    { workspaceId: "billing-workspace", path: cwd },
    { initialModel: { provider, modelId: "scripted" } },
  );
  const ref: SessionRef = opened.ref;
  let latestUpdate: SessionUsageSnapshot | undefined = opened.usage;
  let waiting: ((event: SessionDriverEvent) => void) | undefined;
  const unsubscribe = driver.subscribe(ref, (event) => {
    if (event.type === "sessionUpdated") latestUpdate = event.snapshot.usage;
    if (event.type === "runCompleted" || event.type === "runFailed") waiting?.(event);
  });
  t.after(async () => {
    unsubscribe();
    await driver.closeSession(ref);
  });

  async function turn(response: ScriptedResponse): Promise<SessionUsageSnapshot | undefined> {
    responses.push(response);
    const done = new Promise<SessionDriverEvent>((resolve) => {
      waiting = resolve;
    });
    await driver.sendUserMessage(ref, { text: "hello" });
    const event = await done;
    return event.type === "runCompleted" ? event.snapshot.usage : latestUpdate;
  }
  return { driver, ref, opened, agentDir, transports, turn, latest: () => latestUpdate };
}

await test("the latest response decides the billing type", async (t) => {
  const { driver, ref, opened, turn, latest } = await setup(t, "anthropic");
  assert.equal(opened.usage?.billing, "unknown");
  assert.equal((await turn({ status: 200, headers: A_PLAN }))?.billing, "plan");
  assert.equal((await turn({ status: 200, headers: {} }))?.billing, "unknown");
  assert.equal((await turn({ status: 200, headers: A_KEY }))?.billing, "api_key");
  await driver.setSessionModel(ref, { provider: "openai-codex", modelId: "scripted" });
  assert.equal(latest()?.billing, "unknown");
});

await test("a refused response keeps the shown billing type", async (t) => {
  const { turn } = await setup(t, "openai-codex");
  assert.equal((await turn({ status: 200, headers: codexWindow(7) }))?.billing, "plan");
  const refused = await turn({ status: 429, headers: codexWindow(100, "False") });
  assert.equal(refused?.billing, "plan");
});

await test("other providers carry no billing type", async (t) => {
  const { opened, turn } = await setup(t, "usage-test");
  assert.equal(opened.usage?.billing, undefined);
  const usage = await turn({ status: 200, headers: A_PLAN });
  assert.ok(usage);
  assert.equal("billing" in usage, false);
});

await test("a codex thread asks for sse without changing the user's setting", async (t) => {
  const { agentDir, transports, turn } = await setup(t, "openai-codex", {
    transport: "websocket",
  });
  await turn({ status: 200, headers: codexWindow(7) });
  assert.deepEqual(transports, ["sse"]);
  const settings = JSON.parse(await readFile(join(agentDir, "settings.json"), "utf8")) as {
    transport?: string;
  };
  assert.equal(settings.transport, "websocket");
});

await test("a new session started from a thread does not inherit its billing", async (t) => {
  const started: string[] = [];
  const freshThread: ExtensionFactory = (pi) => {
    pi.on("session_start", (_event, ctx) => {
      started.push(ctx.sessionManager.getSessionId());
    });
    pi.registerCommand("fresh-thread", {
      description: "Start a new session",
      handler: async (_args, ctx) => {
        await ctx.newSession();
      },
    });
  };
  const { driver, ref, turn } = await setup(t, "anthropic", {}, [freshThread]);
  assert.equal((await turn({ status: 200, headers: A_PLAN }))?.billing, "plan");
  await driver.sendUserMessage(ref, { text: "/fresh-thread" });
  const freshId = started.at(-1);
  assert.ok(freshId);
  assert.notEqual(freshId, ref.sessionId);
  const freshRef = { workspaceId: ref.workspaceId, sessionId: freshId };
  t.after(async () => {
    await driver.closeSession(freshRef);
  });
  const fresh = await driver.openSession(freshRef);
  assert.equal(fresh.usage?.billing, "unknown");
});
