import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { SessionRef } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";

/**
 * Each thread's requests go to a local server that records the credential headers, so the
 * billing type's credential is read from the wire, through the real driver and pi sessions.
 */

interface Recorded {
  readonly path: string;
  readonly authorization: string | undefined;
  readonly xApiKey: string | undefined;
}

const PLAN_ANTHROPIC = "sk-ant-oat01-TESTPLAN";
const KEY_ANTHROPIC = "sk-ant-api03-TESTKEY1111";
const KEY_OPENAI = "sk-proj-TESTKEY2222";
const ENV_ANTHROPIC = "sk-ant-api03-ENVKEY3333";
const planJwt = (tag: string) =>
  [
    Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url"),
    Buffer.from(
      JSON.stringify({ "https://api.openai.com/auth": { chatgpt_account_id: `acct-${tag}` }, tag }),
    ).toString("base64url"),
    "sig",
  ].join(".");
const PLAN_OPENAI = planJwt("openai");
const PLAN_CODEX = planJwt("codex");

const oauth = (access: string) => ({
  type: "oauth",
  access,
  refresh: "refresh-unused",
  expires: Date.now() + 86_400_000,
});

const ENV_NAMES = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY"] as const;

async function startServer(): Promise<{ server: Server; url: string; requests: Recorded[] }> {
  const requests: Recorded[] = [];
  const server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      requests.push({
        path: (req.url ?? "").split("?")[0] ?? "",
        authorization: req.headers.authorization,
        xApiKey: req.headers["x-api-key"] as string | undefined,
      });
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "test server" } }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return { server, url: `http://127.0.0.1:${address.port}`, requests };
}

async function setup(auth: Record<string, unknown>) {
  for (const name of ENV_NAMES) delete process.env[name];
  delete process.env.PI_GUI_PROCESS_ROLE;
  const root = await mkdtemp(join(tmpdir(), "pi-gui-billing-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir, { recursive: true });
  await mkdir(workspacePath, { recursive: true });
  const { server, url, requests } = await startServer();
  const authPath = join(agentDir, "auth.json");
  await writeFile(authPath, JSON.stringify(auth));
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        anthropic: { baseUrl: url },
        openai: { baseUrl: `${url}/v1` },
        "openai-codex": { baseUrl: `${url}/codex` },
      },
    }),
  );
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: [], retry: { enabled: false }, transport: "sse" }),
  );
  const keys = new Map<string, string>();
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    providerApiKey: (id) => keys.get(id),
  });
  const { workspace } = await driver.syncWorkspace(workspacePath);
  const writeAuth = (next: Record<string, unknown>) => writeFile(authPath, JSON.stringify(next));
  return { driver, workspace, requests, keys, authPath, writeAuth, server };
}

type Env = Awaited<ReturnType<typeof setup>>;

const MODELS = {
  anthropic: { provider: "anthropic", modelId: "claude-haiku-4-5" },
  openai: { provider: "openai", modelId: "gpt-5.4-mini" },
  codex: { provider: "openai-codex", modelId: "gpt-5.6-luna" },
} as const;

/** Sends one message and waits until the run ends. Rejects when the send itself is refused. */
async function send(env: Env, ref: SessionRef): Promise<void> {
  let ended!: () => void;
  const done = new Promise<void>((resolve) => (ended = resolve));
  const unsubscribe = env.driver.subscribe(ref, (event) => {
    if (event.type === "runCompleted" || event.type === "runFailed") ended();
  });
  try {
    await env.driver.sendUserMessage(ref, { text: "hello" });
    await Promise.race([
      done,
      new Promise((_, reject) => setTimeout(() => reject(new Error("run did not end")), 20_000)),
    ]);
  } finally {
    unsubscribe();
  }
}

async function sendRecording(env: Env, ref: SessionRef): Promise<Recorded[]> {
  const before = env.requests.length;
  await send(env, ref);
  return env.requests.slice(before);
}

async function finish(env: Env): Promise<void> {
  await new Promise<void>((done) => env.server.close(() => done()));
}

await test("plan and API threads of the same maker send with their own credential", async () => {
  const env = await setup({
    anthropic: oauth(PLAN_ANTHROPIC),
    openai: oauth(PLAN_OPENAI),
    "openai-codex": oauth(PLAN_CODEX),
  });
  env.keys.set("anthropic", KEY_ANTHROPIC);
  env.keys.set("openai", KEY_OPENAI);
  const create = (
    model: (typeof MODELS)[keyof typeof MODELS],
    billing: "plan" | "extra_usage" | "api",
  ) =>
    env.driver.createSession(env.workspace, { initialModel: model, billing });

  const anthropicPlan = await create(MODELS.anthropic, "plan");
  const anthropicExtra = await create(MODELS.anthropic, "extra_usage");
  const anthropicApi = await create(MODELS.anthropic, "api");
  const openaiApi = await create(MODELS.openai, "api");
  const codexPlan = await create(MODELS.codex, "plan");

  const [planReq] = await sendRecording(env, anthropicPlan.ref);
  assert.equal(planReq?.path, "/v1/messages");
  assert.equal(planReq?.authorization, `Bearer ${PLAN_ANTHROPIC}`);
  assert.equal(planReq?.xApiKey, undefined);

  const [extraReq] = await sendRecording(env, anthropicExtra.ref);
  assert.equal(extraReq?.path, "/v1/messages");
  assert.equal(extraReq?.authorization, `Bearer ${PLAN_ANTHROPIC}`);
  assert.equal(extraReq?.xApiKey, undefined);

  const [apiReq] = await sendRecording(env, anthropicApi.ref);
  assert.equal(apiReq?.path, "/v1/messages");
  assert.equal(apiReq?.xApiKey, KEY_ANTHROPIC);
  assert.equal(apiReq?.authorization, undefined);

  const [openaiReq] = await sendRecording(env, openaiApi.ref);
  assert.equal(openaiReq?.path, "/v1/responses");
  assert.equal(openaiReq?.authorization, `Bearer ${KEY_OPENAI}`);

  const [codexReq] = await sendRecording(env, codexPlan.ref);
  assert.equal(codexReq?.path, "/codex/responses");
  assert.equal(codexReq?.authorization, `Bearer ${PLAN_CODEX}`);

  env.keys.delete("anthropic");
  const [afterKeyRemoved] = await sendRecording(env, anthropicPlan.ref);
  assert.equal(afterKeyRemoved?.authorization, `Bearer ${PLAN_ANTHROPIC}`);

  env.keys.set("anthropic", KEY_ANTHROPIC);
  await env.writeAuth({ openai: oauth(PLAN_OPENAI), "openai-codex": oauth(PLAN_CODEX) });
  const [afterPlanRemoved] = await sendRecording(env, anthropicApi.ref);
  assert.equal(afterPlanRemoved?.xApiKey, KEY_ANTHROPIC);
  assert.equal(afterPlanRemoved?.authorization, undefined);
  await finish(env);
});

await test("an API thread never sends with the plan sign-in", async () => {
  const env = await setup({ anthropic: oauth(PLAN_ANTHROPIC) });
  const thread = await env.driver.createSession(env.workspace, {
    initialModel: MODELS.anthropic,
    billing: "api",
  });

  const apiMessage = new Error(
    "This thread bills to an API key, but no Anthropic API key is set. Add one under Settings > Providers.",
  );
  await assert.rejects(send(env, thread.ref), apiMessage);
  assert.equal(env.requests.length, 0, "no request goes out without an API key");

  process.env.ANTHROPIC_OAUTH_TOKEN = "sk-ant-oat01-ENVPLAN";
  try {
    await assert.rejects(send(env, thread.ref), apiMessage);
    assert.equal(env.requests.length, 0, "an environment plan token is not an API key");
    process.env.ANTHROPIC_API_KEY = ENV_ANTHROPIC;
    const [second] = await sendRecording(env, thread.ref);
    assert.equal(second?.xApiKey, ENV_ANTHROPIC);
    assert.equal(second?.authorization, undefined);
  } finally {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_OAUTH_TOKEN;
  }

  // (c) A key in auth.json that is an unset $VAR must not let pi fall back to the plan token.
  delete process.env.PI_TEST_UNSET_KEY;
  await env.writeAuth({ anthropic: { type: "api_key", key: "$PI_TEST_UNSET_KEY" } });
  process.env.ANTHROPIC_OAUTH_TOKEN = "sk-ant-oat01-ENVPLAN";
  try {
    const before = env.requests.length;
    await send(env, thread.ref).catch(() => undefined);
    assert.equal(env.requests.length, before, "an unresolved key reference sends nothing");
  } finally {
    delete process.env.ANTHROPIC_OAUTH_TOKEN;
  }
  for (const request of env.requests) {
    assert.ok(!request.authorization?.includes(PLAN_ANTHROPIC), "the plan token was sent");
    assert.ok(!request.authorization?.includes("ENVPLAN"), "the env plan token was sent");
    assert.notEqual(request.xApiKey, PLAN_ANTHROPIC);
  }
  await finish(env);
});

await test("a plan thread without a plan sign-in sends nothing, even with an API key in the environment", async () => {
  const env = await setup({});
  env.keys.set("anthropic", KEY_ANTHROPIC);
  process.env.ANTHROPIC_API_KEY = ENV_ANTHROPIC;
  try {
    const thread = await env.driver.createSession(env.workspace, {
      initialModel: MODELS.anthropic,
      billing: "plan",
    });
    await assert.rejects(
      send(env, thread.ref),
      new Error(
        "This thread bills to your Claude Pro/Max plan, but you are not signed in to it. Sign in under Settings > Providers.",
      ),
    );
    assert.equal(env.requests.length, 0);
    const extra = await env.driver.createSession(env.workspace, {
      initialModel: MODELS.anthropic,
      billing: "extra_usage",
    });
    await assert.rejects(
      send(env, extra.ref),
      new Error(
        "This thread bills to your Claude Pro/Max plan, but you are not signed in to it. Sign in under Settings > Providers.",
      ),
    );
    assert.equal(env.requests.length, 0);
    await assert.rejects(
      env.driver.compactSession(thread.ref),
      new Error(
        "This thread bills to your Claude Pro/Max plan, but you are not signed in to it. Sign in under Settings > Providers.",
      ),
    );
    assert.equal(env.requests.length, 0);
  } finally {
    delete process.env.ANTHROPIC_API_KEY;
  }

  // A reopened plan thread keeps its model and still refuses once the sign-in is gone.
  await env.writeAuth({ anthropic: oauth(PLAN_ANTHROPIC) });
  const reopened = await env.driver.createSession(env.workspace, {
    initialModel: MODELS.anthropic,
    billing: "plan",
  });
  const [planReq] = await sendRecording(env, reopened.ref);
  assert.equal(planReq?.authorization, `Bearer ${PLAN_ANTHROPIC}`);
  await env.driver.closeSession(reopened.ref);
  await env.writeAuth({});
  const requestsBefore = env.requests.length;
  const snapshot = await env.driver.openSession(reopened.ref);
  assert.equal(snapshot.config?.provider, "anthropic");
  await assert.rejects(send(env, reopened.ref), /you are not signed in to it/);
  assert.equal(env.requests.length, requestsBefore, "no request after the sign-in is gone");

  // With another default model and only an OpenAI key, a reopened plan thread keeps its model.
  const openaiModel = (
    await env.driver.runtimeSupervisor.getRuntimeSnapshot(env.workspace)
  ).models.find((model) => model.providerId === "openai");
  assert.ok(openaiModel, "the runtime lists an openai model");
  await writeFile(
    join(dirname(env.authPath), "settings.json"),
    JSON.stringify({
      packages: [],
      retry: { enabled: false },
      transport: "sse",
      defaultProvider: "openai",
      defaultModel: openaiModel.modelId,
      enabledModels: [`openai/${openaiModel.modelId}`],
    }),
  );
  env.keys.delete("anthropic");
  env.keys.set("openai", KEY_OPENAI);
  await env.writeAuth({ anthropic: oauth(PLAN_ANTHROPIC) });
  const third = await env.driver.createSession(env.workspace, {
    initialModel: MODELS.anthropic,
    billing: "plan",
  });
  const [thirdReq] = await sendRecording(env, third.ref);
  assert.equal(thirdReq?.authorization, `Bearer ${PLAN_ANTHROPIC}`);
  await env.driver.closeSession(third.ref);
  await env.writeAuth({});
  const thirdBefore = env.requests.length;
  const thirdSnapshot = await env.driver.openSession(third.ref);
  assert.equal(thirdSnapshot.config?.provider, "anthropic");
  await assert.rejects(send(env, third.ref), /you are not signed in to it/);
  assert.equal(env.requests.length, thirdBefore);
  assert.ok(!env.requests.some((request) => request.path === "/v1/responses"));
  await finish(env);
});

await test("a thread's billing type follows the plan sign-in at its first send and then stays", async () => {
  const env = await setup({ "openai-codex": oauth(PLAN_CODEX) });
  env.keys.set("anthropic", KEY_ANTHROPIC);

  await env.writeAuth({ anthropic: oauth(PLAN_ANTHROPIC), "openai-codex": oauth(PLAN_CODEX) });
  const threadA = await env.driver.createSession(env.workspace, { initialModel: MODELS.anthropic });
  const threadB = await env.driver.createSession(env.workspace, { initialModel: MODELS.anthropic });
  const [a1] = await sendRecording(env, threadA.ref);
  assert.equal(a1?.authorization, `Bearer ${PLAN_ANTHROPIC}`);

  await env.writeAuth({ "openai-codex": oauth(PLAN_CODEX) });
  const [b1] = await sendRecording(env, threadB.ref);
  assert.equal(b1?.xApiKey, KEY_ANTHROPIC);

  await env.writeAuth({ anthropic: oauth(PLAN_ANTHROPIC), "openai-codex": oauth(PLAN_CODEX) });
  await env.driver.closeSession(threadA.ref);
  await env.driver.closeSession(threadB.ref);
  const [a2] = await sendRecording(env, threadA.ref);
  assert.equal(a2?.authorization, `Bearer ${PLAN_ANTHROPIC}`);
  const [b2] = await sendRecording(env, threadB.ref);
  assert.equal(b2?.xApiKey, KEY_ANTHROPIC);
  assert.equal(b2?.authorization, undefined);

  await env.driver.setSessionModel(threadB.ref, MODELS.codex);
  const [b3] = await sendRecording(env, threadB.ref);
  assert.equal(b3?.path, "/codex/responses");
  assert.equal(b3?.authorization, `Bearer ${PLAN_CODEX}`);
  await finish(env);
});

await test("a thread on openai defaults to the API key although a ChatGPT sign-in is stored", async () => {
  const env = await setup({ openai: oauth(PLAN_OPENAI) });
  env.keys.set("openai", KEY_OPENAI);
  const thread = await env.driver.createSession(env.workspace, { initialModel: MODELS.openai });
  const [request] = await sendRecording(env, thread.ref);
  assert.equal(request?.authorization, `Bearer ${KEY_OPENAI}`);
  await finish(env);
});

await test("a thread with a stored plan on openai sends nothing until a model is picked again", async () => {
  const env = await setup({ openai: oauth(PLAN_OPENAI) });
  env.keys.set("openai", KEY_OPENAI);
  const create = () =>
    env.driver.createSession(env.workspace, { initialModel: MODELS.openai, billing: "plan" });
  const first = await create();
  const second = await create();
  const refusal = new Error(
    'This thread uses "Sign in with ChatGPT", and this app cannot confirm how that is billed. Pick a model again to choose the billing.',
  );
  for (const thread of [first, second]) {
    await assert.rejects(send(env, thread.ref), refusal);
    assert.equal(env.requests.length, 0);
    assert.equal((await env.driver.openSession(thread.ref)).config?.billing, "plan");
  }

  await env.driver.setSessionModel(first.ref, { ...MODELS.openai, billing: "api" });
  await env.driver.setSessionModel(second.ref, MODELS.openai);
  for (const thread of [first, second]) {
    const [request] = await sendRecording(env, thread.ref);
    assert.equal(request?.authorization, `Bearer ${KEY_OPENAI}`);
  }
  await finish(env);
});

await test("a thread title request uses the thread's billing credential", async () => {
  const cases = [
    { maker: "anthropic", billing: "api" },
    { maker: "openai", billing: "api" },
    { maker: "openai", billing: undefined },
    { maker: "anthropic", billing: "extra_usage" },
  ] as const;
  for (const { maker, billing } of cases) {
    const env = await setup({
      anthropic: oauth(PLAN_ANTHROPIC),
      openai: oauth(PLAN_OPENAI),
    });
    env.keys.set("anthropic", KEY_ANTHROPIC);
    env.keys.set("openai", KEY_OPENAI);
    try {
      await env.driver.generateThreadTitle(env.workspace, {
        prompt: "hello",
        model: { ...MODELS[maker], ...(billing ? { billing } : {}) },
      });
      assert.ok(env.requests.length > 0);
      for (const request of env.requests) {
        if (billing === "extra_usage") {
          assert.equal(request.authorization, `Bearer ${PLAN_ANTHROPIC}`);
          assert.equal(request.xApiKey, undefined);
        } else if (maker === "anthropic") {
          assert.equal(request.xApiKey, KEY_ANTHROPIC);
          assert.equal(request.authorization, undefined);
        } else {
          assert.equal(request.authorization, `Bearer ${KEY_OPENAI}`);
        }
      }
    } finally {
      await finish(env);
    }
  }
});

await test("picking the API key recovers a stopped openai thread when models.json sets authHeader", async () => {
  const env = await setup({ openai: oauth(PLAN_OPENAI) });
  try {
    const modelsPath = join(dirname(env.authPath), "models.json");
    const models = JSON.parse(await readFile(modelsPath, "utf8")) as {
      providers: { openai: { authHeader?: boolean } };
    };
    models.providers.openai.authHeader = true;
    await writeFile(modelsPath, JSON.stringify(models));
    const thread = await env.driver.createSession(env.workspace, {
      initialModel: MODELS.openai,
      billing: "plan",
    });
    const pickApi = () =>
      env.driver.setSessionModel(thread.ref, { ...MODELS.openai, billing: "api" });

    await assert.rejects(pickApi(), /no OpenAI API key is set/);
    assert.equal((await env.driver.openSession(thread.ref)).config?.billing, "plan");

    env.keys.set("openai", KEY_OPENAI);
    await pickApi();
    const [request] = await sendRecording(env, thread.ref);
    assert.equal(request?.authorization, `Bearer ${KEY_OPENAI}`);
  } finally {
    await finish(env);
  }
});

await test("a title request with a billing type sends nothing when that credential is missing", async () => {
  const env = await setup({ anthropic: oauth(PLAN_ANTHROPIC) });
  try {
    await env.driver.generateThreadTitle(env.workspace, {
      prompt: "hello",
      model: { ...MODELS.openai, billing: "api" },
    });
    assert.equal(env.requests.length, 0);
  } finally {
    await finish(env);
  }
});

/** The supervisor's live session runtime, to hold one auth check open. */
interface HeldRuntime {
  getAuth: (target: { id: string } | string, ...rest: unknown[]) => Promise<unknown>;
}

await test("a pending billing pick does not change the credential of a send", async () => {
  const env = await setup({ anthropic: oauth(PLAN_ANTHROPIC) });
  try {
    env.keys.set("anthropic", KEY_ANTHROPIC);
    const thread = await env.driver.createSession(env.workspace, {
      initialModel: MODELS.anthropic,
      billing: "plan",
    });
    const { supervisor } = env.driver as unknown as {
      supervisor: { records: Map<string, { session: { modelRuntime: HeldRuntime } }> };
    };
    const [record] = supervisor.records.values();
    assert.ok(record);
    const runtime = record.session.modelRuntime;
    const getAuth = runtime.getAuth.bind(runtime);
    let paused!: () => void;
    let release!: () => void;
    const started = new Promise<"held">((resolve) => (paused = () => resolve("held")));
    const hold = new Promise<void>((resolve) => (release = resolve));
    runtime.getAuth = async (target, ...rest) => {
      if (typeof target === "object" && target.id === "claude-sonnet-4-6") {
        paused();
        await hold;
        throw new Error("simulated auth check failure");
      }
      return getAuth(target, ...rest);
    };
    const config = async () => (await env.driver.openSession(thread.ref)).config;
    const pick = env.driver
      .setSessionModel(thread.ref, {
        provider: "anthropic",
        modelId: "claude-sonnet-4-6",
        billing: "api",
      })
      .then(
        () => "picked" as const,
        () => "rejected" as const,
      );

    if ((await Promise.race([started, pick])) === "held") {
      try {
        const [request] = await sendRecording(env, thread.ref);
        assert.equal(request?.authorization, `Bearer ${PLAN_ANTHROPIC}`);
        assert.equal(request?.xApiKey, undefined);
      } finally {
        release();
      }
      assert.equal(await pick, "rejected");
      assert.equal((await config())?.billing, "plan");
    } else {
      assert.equal(await pick, "picked");
      assert.equal((await config())?.billing, "api");
    }
  } finally {
    await finish(env);
  }
});
