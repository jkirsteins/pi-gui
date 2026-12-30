import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server, type ServerResponse } from "node:http";
import { access, mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import type { SessionRef } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";

/**
 * A local server answers each request with the billing headers a test sets, through the real
 * driver and pi sessions.
 */

type Billing = "plan" | "extra_usage" | "api";

interface Answer {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  /** The reply's one content: a `bash` call or a text. A refused answer has neither. */
  readonly tool?: string;
}

interface Recorded {
  readonly path: string;
  readonly body: string;
}

const UNIFIED = "anthropic-ratelimit-unified-";
const ANTHROPIC = {
  plan: { [`${UNIFIED}status`]: "allowed", [`${UNIFIED}representative-claim`]: "five_hour" },
  extraUsage: {
    [`${UNIFIED}status`]: "rejected",
    [`${UNIFIED}representative-claim`]: "overage",
    [`${UNIFIED}overage-status`]: "allowed",
  },
  api: { "anthropic-ratelimit-requests-limit": "50" },
  unknown: {},
  limit: {
    [`${UNIFIED}status`]: "rejected",
    [`${UNIFIED}representative-claim`]: "five_hour",
    [`${UNIFIED}overage-status`]: "rejected",
  },
} as const;
const codex = (used: string, credits: string): Record<string, string> => ({
  "x-codex-plan-type": "plus",
  "x-codex-primary-window-minutes": "300",
  "x-codex-primary-used-percent": used,
  "x-codex-credits-has-credits": credits,
});

const planJwt = [
  Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url"),
  Buffer.from(
    JSON.stringify({ "https://api.openai.com/auth": { chatgpt_account_id: "acct" } }),
  ).toString("base64url"),
  "sig",
].join(".");

const oauth = (access: string) => ({
  type: "oauth",
  access,
  refresh: "refresh-unused",
  expires: Date.now() + 86_400_000,
});

const MODELS = {
  anthropic: { provider: "anthropic", modelId: "claude-haiku-4-5" },
  openai: { provider: "openai", modelId: "gpt-5.4-mini" },
  codex: { provider: "openai-codex", modelId: "gpt-5.6-luna" },
} as const;
type Maker = keyof typeof MODELS;

function sse(events: readonly Record<string, unknown>[]): string {
  return events
    .map((event) => `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");
}

function anthropicStream(tool: string | undefined): string {
  return sse([
    {
      type: "message_start",
      message: {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-haiku-4-5",
        content: [],
        stop_reason: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
    {
      type: "content_block_start",
      index: 0,
      content_block: tool
        ? { type: "tool_use", id: "toolu_1", name: "bash", input: {} }
        : { type: "text", text: "" },
    },
    {
      type: "content_block_delta",
      index: 0,
      delta: tool
        ? { type: "input_json_delta", partial_json: JSON.stringify({ command: tool }) }
        : { type: "text_delta", text: "done" },
    },
    { type: "content_block_stop", index: 0 },
    {
      type: "message_delta",
      delta: { stop_reason: tool ? "tool_use" : "end_turn" },
      usage: { output_tokens: 1 },
    },
    { type: "message_stop" },
  ]);
}

function responsesStream(tool: string | undefined): string {
  if (!tool) {
    return sse([
      { type: "response.created", response: { id: "resp_2" } },
      {
        type: "response.completed",
        response: {
          id: "resp_2",
          status: "completed",
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      },
    ]);
  }
  const item = {
    type: "function_call",
    id: "fc_1",
    call_id: "call_1",
    name: "bash",
    arguments: JSON.stringify({ command: tool }),
    status: "completed",
  };
  return sse([
    { type: "response.created", response: { id: "resp_1" } },
    { type: "response.output_item.added", output_index: 0, item: { ...item, arguments: "" } },
    { type: "response.output_item.done", output_index: 0, item },
    {
      type: "response.completed",
      response: { id: "resp_1", status: "completed", usage: { input_tokens: 1, output_tokens: 1 } },
    },
  ]);
}

function reply(res: ServerResponse, path: string, answer: Answer): void {
  if (answer.status >= 400) {
    res.writeHead(answer.status, { "content-type": "application/json", ...answer.headers });
    res.end(JSON.stringify({ error: { type: "rate_limit_error", message: "slow down" } }));
    return;
  }
  res.writeHead(answer.status, { "content-type": "text/event-stream", ...answer.headers });
  res.end(path === "/v1/messages" ? anthropicStream(answer.tool) : responsesStream(answer.tool));
}

async function setup() {
  for (const name of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY"]) {
    delete process.env[name];
  }
  delete process.env.PI_GUI_PROCESS_ROLE;
  const root = await mkdtemp(join(tmpdir(), "pi-gui-billing-stop-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir, { recursive: true });
  await mkdir(workspacePath, { recursive: true });

  const requests: Recorded[] = [];
  const env = {
    requests,
    answer: async (_body: string): Promise<Answer> => ({ status: 200, headers: {} }),
  };
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const path = (req.url ?? "").split("?")[0] ?? "";
      const body = Buffer.concat(chunks).toString("utf8");
      requests.push({ path, body });
      env.answer(body).then(
        (answer) => reply(res, path, answer),
        () => res.destroy(),
      );
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}`;

  await writeFile(
    join(agentDir, "auth.json"),
    JSON.stringify({ anthropic: oauth("sk-ant-oat01-TESTPLAN"), "openai-codex": oauth(planJwt) }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        anthropic: { baseUrl: url },
        openai: { baseUrl: `${url}/v1` },
        "openai-codex": { baseUrl: `${url}/codex` },
        custom: {
          baseUrl: url,
          apiKey: "local",
          api: "anthropic-messages",
          models: [{ id: "custom-model", name: "Custom" }],
        },
      },
    }),
  );
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      packages: [],
      retry: { enabled: true, maxRetries: 2, baseDelayMs: 50, provider: { maxRetries: 2 } },
      transport: "sse",
    }),
  );
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    providerApiKey: (id) => (id === "anthropic" ? "sk-ant-api03-TESTKEY" : "sk-proj-TESTKEY"),
  });
  const { workspace } = await driver.syncWorkspace(workspacePath);
  const create = (maker: Maker, billing: Billing) =>
    driver.createSession(workspace, { initialModel: MODELS[maker], billing });
  const close = async () => {
    await driver.closeAllSessions();
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  };
  return Object.assign(env, { driver, workspace, workspacePath, create, close });
}

/** One tool call, then text: a run that is not stopped still ends. */
function toolOnce(headers: Answer["headers"], tool: string): () => Promise<Answer> {
  let next: string | undefined = tool;
  return async () => {
    const answer = { status: 200, headers, ...(next ? { tool: next } : {}) };
    next = undefined;
    return answer;
  };
}

type Env = Awaited<ReturnType<typeof setup>>;

/** Resolves when the thread's next run ends, with its error message when it failed. */
function runEnd(env: Env, ref: SessionRef): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("run did not end")), 20_000);
    const unsubscribe = env.driver.subscribe(ref, (event) => {
      if (event.type !== "runCompleted" && event.type !== "runFailed") return;
      clearTimeout(timer);
      queueMicrotask(() => unsubscribe());
      resolve(event.type === "runFailed" ? event.error.message : undefined);
    });
  });
}

async function send(env: Env, ref: SessionRef, text = "hello"): Promise<string | undefined> {
  const ended = runEnd(env, ref);
  await env.driver.sendUserMessage(ref, { text });
  return ended;
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

const billingOf = async (env: Env, ref: SessionRef) =>
  (await env.driver.openSession(ref)).config?.billing;

const STOP_TAIL =
  "Nothing more is sent until you send again or pick another model or billing type.";
const mismatch = (chosen: string, maker: string, reported: string) =>
  `This run stopped: this thread bills to ${chosen}, but the ${maker} reply was billed to ${reported}. ${STOP_TAIL}`;
const planLimit = (maker: string) =>
  `This run stopped: your ${maker} plan limit is reached, and extra usage is not available. ${STOP_TAIL}`;

await test("only a reply that does not match stops the run", async () => {
  const env = await setup();
  try {
    const stops = [
      ["anthropic", "plan", ANTHROPIC.api, mismatch("Plan", "Anthropic", "API key")],
      ["anthropic", "plan", ANTHROPIC.extraUsage, mismatch("Plan", "Anthropic", "Extra usage")],
      ["anthropic", "extra_usage", ANTHROPIC.api, mismatch("Extra usage", "Anthropic", "API key")],
      ["anthropic", "api", ANTHROPIC.plan, mismatch("API key", "Anthropic", "Plan")],
      ["codex", "plan", codex("100", "true"), mismatch("Plan", "OpenAI", "Extra usage")],
      ["openai", "api", codex("10", "false"), mismatch("API key", "OpenAI", "Plan")],
    ] as const;
    for (const [maker, billing, headers, message] of stops) {
      const marker = join(env.workspacePath, `ran-${env.requests.length}`);
      env.answer = toolOnce(headers, `touch '${marker}'`);
      const { ref } = await env.create(maker, billing);
      const before = env.requests.length;
      assert.equal(await send(env, ref), message, `${maker} ${billing}`);
      assert.equal(env.requests.length - before, 1, `${maker} ${billing}: one request`);
      assert.equal(await exists(marker), false, "the tool did not run");
      assert.equal(await billingOf(env, ref), billing);
    }

    const goOn = [
      ["plan", ANTHROPIC.plan],
      ["extra_usage", ANTHROPIC.plan],
      ["extra_usage", ANTHROPIC.extraUsage],
      ["api", ANTHROPIC.api],
      ["plan", ANTHROPIC.unknown],
    ] as const;
    for (const [billing, headers] of goOn) {
      env.answer = toolOnce(headers, "true");
      const { ref } = await env.create("anthropic", billing);
      const before = env.requests.length;
      assert.equal(await send(env, ref), undefined, `${billing} goes on`);
      assert.equal(env.requests.length - before, 2);
    }
  } finally {
    await env.close();
  }
});

await test("only a proven plan limit gives the plan limit message", async () => {
  const env = await setup();
  try {
    const cases = [
      ["anthropic", ANTHROPIC.limit, "Anthropic"],
      ["codex", codex("100", "false"), "OpenAI"],
    ] as const;
    for (const [maker, headers, name] of cases) {
      env.answer = async () => ({ status: 429, headers });
      for (const billing of ["plan", "extra_usage"] as const) {
        const { ref } = await env.create(maker, billing);
        const before = env.requests.length;
        assert.equal(await send(env, ref), planLimit(name), `${maker} ${billing}`);
        assert.equal(env.requests.length - before, 1, `${maker} ${billing}: one request`);
        assert.equal(await billingOf(env, ref), billing);
      }
    }

    env.answer = async () => ({ status: 429, headers: { "retry-after": "0" } });
    const { ref } = await env.create("anthropic", "plan");
    const before = env.requests.length;
    const error = await send(env, ref);
    assert.ok(error && !error.includes("plan limit"), error);
    assert.ok(env.requests.length - before > 1, "pi retries a plain 429");
  } finally {
    await env.close();
  }
});

interface LiveSession {
  readonly modelRuntime: ModelRuntime;
  setModel(model: unknown): Promise<void>;
  sendCustomMessage(
    message: { customType: string; content: string; display: boolean },
    options: { triggerTurn: boolean },
  ): Promise<void>;
}

function liveSession(env: Env, ref: SessionRef): LiveSession {
  const { supervisor } = env.driver as unknown as {
    supervisor: { records: Map<string, { ref: SessionRef; session: LiveSession }> };
  };
  const record = [...supervisor.records.values()].find(
    (entry) => entry.ref.sessionId === ref.sessionId,
  );
  assert.ok(record);
  return record.session;
}

/** What an extension does to start a turn. */
async function startExtensionTurn(env: Env, ref: SessionRef): Promise<void> {
  const ended = runEnd(env, ref);
  await liveSession(env, ref).sendCustomMessage(
    { customType: "test-nudge", content: "go on", display: false },
    { triggerTurn: true },
  );
  await ended;
}

const queued = (id: string, text: string) => ({
  id,
  mode: "followUp" as const,
  text,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

const queueOf = async (env: Env, ref: SessionRef) =>
  (await env.driver.openSession(ref)).queuedMessages?.map((message) => message.text) ?? [];

async function until(check: () => boolean, what: string): Promise<void> {
  for (let tries = 0; !check(); tries += 1) {
    assert.ok(tries < 400, what);
    await new Promise((done) => setTimeout(done, 50));
  }
}

const settle = () => new Promise((done) => setTimeout(done, 500));

await test("a stopped thread waits for a send or a pick", async () => {
  const env = await setup();
  try {
    const threads: SessionRef[] = [];
    for (const name of ["one", "two", "three"]) {
      let release!: () => void;
      const held = new Promise<void>((done) => (release = done));
      const answer = toolOnce(ANTHROPIC.extraUsage, "true");
      env.answer = async () => {
        await held;
        return answer();
      };
      const { ref } = await env.create("anthropic", "plan");
      const ended = runEnd(env, ref);
      const before = env.requests.length;
      const sent = env.driver.sendUserMessage(ref, { text: `first ${name}` });
      await until(() => env.requests.length > before, "the request arrived");
      await env.driver.replaceQueuedMessages(ref, [queued(`q-${name}`, `queued ${name}`)]);
      release();
      await sent;
      assert.equal(await ended, mismatch("Plan", "Anthropic", "Extra usage"));
      await startExtensionTurn(env, ref);
      await settle();
      assert.equal(env.requests.length - before, 1, `${name}: one request`);
      assert.deepEqual(await queueOf(env, ref), [`queued ${name}`]);
      threads.push(ref);
    }

    const stopped = env.requests.length;
    env.answer = async () => ({ status: 200, headers: ANTHROPIC.plan });
    for (const [index, ref] of threads.entries()) {
      await env.driver.closeSession(ref);
      await env.driver.openSession(ref);
      await env.driver.replaceQueuedMessages(ref, [queued(`later-${index}`, `later ${index}`)]);
      await settle();
      assert.deepEqual(await queueOf(env, ref), [`later ${index}`]);
    }
    assert.equal(env.requests.length, stopped, "a reopened thread sends nothing");

    const newTexts = (from: number) =>
      env.requests.slice(from).map((request) => {
        const { messages, model } = JSON.parse(request.body) as {
          messages: { role: string; content: unknown }[];
          model: string;
        };
        const last = messages.filter((message) => message.role === "user").at(-1);
        return { model, text: JSON.stringify(last?.content) };
      });
    const goesOn = async (index: number, act: () => Promise<unknown>, expected: string[]) => {
      const from = env.requests.length;
      await act();
      await until(
        () => env.requests.length >= from + expected.length,
        `thread ${index} goes on: ${env.requests.length - from} requests`,
      );
      await settle();
      const texts = newTexts(from);
      assert.equal(texts.length, expected.length);
      expected.forEach((text, at) => assert.ok(texts[at]!.text.includes(text), texts[at]!.text));
      assert.deepEqual(await queueOf(env, threads[index]!), []);
      return texts;
    };

    await goesOn(0, () => env.driver.sendUserMessage(threads[0]!, { text: "from the user" }), [
      "from the user",
      "later 0",
    ]);
    env.answer = async () => ({ status: 200, headers: ANTHROPIC.extraUsage });
    await goesOn(
      1,
      () =>
        env.driver.setSessionModel(threads[1]!, {
          ...MODELS.anthropic,
          billing: "extra_usage",
        }),
      ["later 1"],
    );
    env.answer = async () => ({ status: 200, headers: ANTHROPIC.plan });
    const [third] = await goesOn(
      2,
      () =>
        env.driver.setSessionModel(threads[2]!, {
          provider: "anthropic",
          modelId: "claude-sonnet-4-6",
          billing: "plan",
        }),
      ["later 2"],
    );
    assert.equal(third?.model, "claude-sonnet-4-6");

    for (const ref of threads) {
      await env.driver.closeSession(ref);
      const snapshot = await env.driver.openSession(ref);
      assert.equal(snapshot.config?.billingStop, undefined, "the stop stays cleared");
    }
  } finally {
    await env.close();
  }
});

/** A plan thread stopped by one extra usage reply; the server answers with plan from then on. */
async function stoppedThread(env: Env): Promise<SessionRef> {
  const { ref } = await env.create("anthropic", "plan");
  env.answer = async () => ({ status: 200, headers: ANTHROPIC.extraUsage });
  assert.equal(await send(env, ref), mismatch("Plan", "Anthropic", "Extra usage"));
  env.answer = async () => ({ status: 200, headers: ANTHROPIC.plan });
  return ref;
}

/** A message put in the queue stays there and no request goes out. */
async function expectWaits(env: Env, ref: SessionRef): Promise<void> {
  const before = env.requests.length;
  await env.driver.replaceQueuedMessages(ref, [queued("waiting", "waiting")]);
  await settle();
  assert.equal(env.requests.length, before, "a stopped thread sends nothing");
  assert.deepEqual(await queueOf(env, ref), ["waiting"]);
  assert.ok((await env.driver.openSession(ref)).config?.billingStop);
}

await test("a reply to a request from before a pick stops only its run", async () => {
  const env = await setup();
  try {
    const picks = [
      { ...MODELS.anthropic, billing: "extra_usage" },
      { provider: "anthropic", modelId: "claude-sonnet-4-6", billing: "plan" },
    ] as const;
    for (const pick of picks) {
      let release!: () => void;
      const held = new Promise<void>((done) => (release = done));
      env.answer = async () => {
        await held;
        return { status: 200, headers: ANTHROPIC.extraUsage };
      };
      const { ref } = await env.create("anthropic", "plan");
      const before = env.requests.length;
      const ended = runEnd(env, ref);
      const working = startExtensionTurn(env, ref);
      await until(() => env.requests.length > before, "the request arrived");
      await env.driver.setSessionModel(ref, pick);
      release();
      assert.equal(await ended, mismatch("Plan", "Anthropic", "Extra usage"));
      await working;
      await env.driver.closeSession(ref);
      const { config } = await env.driver.openSession(ref);
      assert.equal(config?.modelId, pick.modelId);
      assert.equal(config?.billing, pick.billing);
      assert.equal(config?.billingStop, undefined);
    }
  } finally {
    await env.close();
  }
});

await test("a stopped thread sends nothing on a provider an extension picked", async () => {
  const env = await setup();
  try {
    const ref = await stoppedThread(env);
    const live = liveSession(env, ref);
    const custom = live.modelRuntime.getModel("custom", "custom-model");
    assert.ok(custom);
    await live.setModel(custom);
    await startExtensionTurn(env, ref);
    assert.equal(env.requests.length, 1);
    await expectWaits(env, ref);
  } finally {
    await env.close();
  }
});

await test("a stop stays when the thread moves to an earlier reply", async () => {
  const env = await setup();
  try {
    const { ref } = await env.create("anthropic", "plan");
    env.answer = async () => ({ status: 200, headers: ANTHROPIC.plan });
    await send(env, ref, "first");
    const earlier = (await env.driver.getSessionTree(ref)).leafId;
    assert.ok(earlier);
    env.answer = async () => ({ status: 200, headers: ANTHROPIC.extraUsage });
    assert.equal(await send(env, ref, "second"), mismatch("Plan", "Anthropic", "Extra usage"));
    env.answer = async () => ({ status: 200, headers: ANTHROPIC.plan });
    await env.driver.navigateSessionTree(ref, earlier, { label: "earlier" });
    await expectWaits(env, ref);
    await env.driver.closeSession(ref);
    await env.driver.openSession(ref);
    await expectWaits(env, ref);

    assert.equal(await send(env, ref, "go on"), undefined);
    await env.driver.closeSession(ref);
    assert.equal((await env.driver.openSession(ref)).config?.billingStop, undefined);
  } finally {
    await env.close();
  }
});

await test("an extension command does not clear a stop", async () => {
  const env = await setup();
  try {
    const ref = await stoppedThread(env);
    await assert.rejects(
      env.driver.sendUserMessage(ref, { text: "/missing", extensionCommandOnly: true }),
      /not an extension command/,
    );
    await expectWaits(env, ref);
  } finally {
    await env.close();
  }
});

await test("a mismatch after a plain 429 is not reported as a provider limit", async () => {
  const env = await setup();
  try {
    const { ref } = await env.create("anthropic", "plan");
    const seen: string[] = [];
    env.driver.subscribe(ref, (event) => {
      if (event.type === "providerLimit") seen.push(`limit ${event.state}`);
      if (event.type === "runFailed") seen.push(`failed ${event.limitProvider ?? "no limit"}`);
    });
    env.answer = async () =>
      env.requests.length === 1
        ? { status: 429, headers: { "retry-after": "0" } }
        : { status: 200, headers: ANTHROPIC.extraUsage };
    assert.equal(await send(env, ref), mismatch("Plan", "Anthropic", "Extra usage"));
    assert.deepEqual(seen, ["limit refused", "failed no limit"]);
  } finally {
    await env.close();
  }
});

await test("an extension's first turn on a default thread is checked", async () => {
  const env = await setup();
  try {
    const { ref } = await env.driver.createSession(env.workspace, {
      initialModel: MODELS.anthropic,
    });
    const marker = join(env.workspacePath, "first-turn");
    env.answer = toolOnce(ANTHROPIC.extraUsage, `touch '${marker}'`);
    const ended = runEnd(env, ref);
    await startExtensionTurn(env, ref);
    assert.equal(await ended, mismatch("Plan", "Anthropic", "Extra usage"));
    assert.equal(env.requests.length, 1);
    assert.equal(await exists(marker), false, "the tool did not run");
  } finally {
    await env.close();
  }
});

await test("a side request on another provider keeps the thread's billing choice", async () => {
  const env = await setup();
  try {
    const { ref } = await env.create("anthropic", "api");
    env.answer = async () => ({ status: 200, headers: ANTHROPIC.api });
    const { modelRuntime } = liveSession(env, ref);
    const other = modelRuntime.getModel(MODELS.openai.provider, MODELS.openai.modelId);
    assert.ok(other);
    env.answer = async () => ({ status: 200, headers: {} });
    await modelRuntime.completeSimple(other, {
      messages: [{ role: "user", content: "side", timestamp: 0 }],
    });
    assert.equal(env.requests.length, 1, "the side request went out");
    env.answer = async () => ({ status: 200, headers: ANTHROPIC.api });
    assert.equal(await send(env, ref), undefined);
    assert.equal(await billingOf(env, ref), "api");
  } finally {
    await env.close();
  }
});

await test("an extension's turn on another provider follows the thread's billing type", async () => {
  const env = await setup();
  try {
    const { ref } = await env.create("anthropic", "plan");
    const live = liveSession(env, ref);
    const codexModel = live.modelRuntime.getModel(MODELS.codex.provider, MODELS.codex.modelId);
    assert.ok(codexModel);
    await live.setModel(codexModel);
    env.answer = async () => ({ status: 200, headers: codex("100", "true") });
    const ended = runEnd(env, ref);
    await startExtensionTurn(env, ref);
    assert.equal(await ended, mismatch("Plan", "OpenAI", "Extra usage"));
    assert.equal(env.requests.length, 1);
  } finally {
    await env.close();
  }
});

type SideOptions = Parameters<ModelRuntime["completeSimple"]>[2];

/** What an extension does to ask a model something beside the run. */
function sideRequest(env: Env, ref: SessionRef, maker: Maker, options?: SideOptions) {
  const { modelRuntime } = liveSession(env, ref);
  const model = modelRuntime.getModel(MODELS[maker].provider, MODELS[maker].modelId);
  assert.ok(model);
  return modelRuntime.completeSimple(
    model,
    { messages: [{ role: "user", content: "side", timestamp: 0 }] },
    options,
  );
}

/** A point where a test holds a request. */
function gate() {
  let release!: () => void;
  const released = new Promise<void>((done) => (release = done));
  const state = {
    reached: false,
    release,
    hold: async () => {
      state.reached = true;
      await released;
    },
  };
  return state;
}

await test("a stop blocks a request that is still on its way", async () => {
  const points: Record<string, (hold: () => Promise<void>) => SideOptions> = {
    headers: (hold) => ({
      transformHeaders: async (headers) => {
        await hold();
        return headers;
      },
    }),
    payload: (hold) => ({
      onPayload: async () => {
        await hold();
        return undefined;
      },
    }),
    // The first attempt is refused with a 503; the stop is saved before the next attempt.
    retry: () => ({ maxRetries: 2 }),
  };
  for (const maker of ["anthropic", "openai", "codex"] as const) {
    for (const [point, optionsAt] of Object.entries(points)) {
      // A Codex request is never repeated.
      if (maker === "codex" && point === "retry") continue;
      const label = `${maker} ${point}`;
      const env = await setup();
      const main = gate();
      const side = gate();
      try {
        // Codex needs the plan sign-in and OpenAI an API key.
        const billing = maker === "openai" ? "api" : "plan";
        const { ref } = await env.create("anthropic", billing);
        env.answer = async (body) => {
          if (body.includes('"side"')) {
            side.reached = true;
            return { status: 503, headers: { "retry-after-ms": "1500" } };
          }
          await main.hold();
          return { status: 200, headers: ANTHROPIC.extraUsage };
        };
        const run = send(env, ref);
        await until(() => main.reached, `${label}: the run's request is out`);
        const reply = sideRequest(env, ref, maker, optionsAt(side.hold));
        await until(() => side.reached, `${label}: the side request is held`);
        const sent = env.requests.length;
        main.release();
        const text = mismatch(billing === "api" ? "API key" : "Plan", "Anthropic", "Extra usage");
        assert.equal(await run, text, label);
        side.release();
        const { stopReason, errorMessage } = await reply;
        assert.equal(stopReason, "error", label);
        assert.ok(errorMessage?.includes(text), `${label}: ${errorMessage}`);
        assert.equal(env.requests.length, sent, label);
      } finally {
        main.release();
        side.release();
        await env.close();
      }
    }
  }
});

await test("a reply is checked with the type its credential was read for", async () => {
  const env = await setup();
  const auth = gate();
  const headers = gate();
  try {
    const { ref } = await env.create("anthropic", "plan");
    const { modelRuntime } = liveSession(env, ref);

    // Picked before the read: the new key is sent, and its reply counts.
    const getAuth = modelRuntime.getAuth.bind(modelRuntime);
    modelRuntime.getAuth = (async (...args: Parameters<typeof getAuth>) => {
      await auth.hold();
      return getAuth(...args);
    }) as typeof getAuth;
    env.answer = async () => ({ status: 200, headers: ANTHROPIC.api });
    const before = sideRequest(env, ref, "anthropic");
    await until(() => auth.reached, "held before the credential is read");
    await env.driver.setSessionModel(ref, { ...MODELS.anthropic, billing: "api" });
    auth.release();
    assert.equal((await before).stopReason, "stop");
    modelRuntime.getAuth = getAuth;

    // Picked after the read: the old key is sent, and its reply counts too.
    const after = sideRequest(env, ref, "anthropic", {
      transformHeaders: async (value) => {
        await headers.hold();
        return value;
      },
    });
    await until(() => headers.reached, "held after the credential is read");
    await env.driver.setSessionModel(ref, { ...MODELS.anthropic, billing: "plan" });
    headers.release();
    assert.equal((await after).stopReason, "stop");
    assert.equal(env.requests.length, 2);
  } finally {
    auth.release();
    headers.release();
    await env.close();
  }
});

await test("a request behind a virtual model is checked once, for the provider that sends it", async () => {
  const env = await setup();
  try {
    const { ref } = await env.driver.createSession(env.workspace, {
      initialModel: MODELS.anthropic,
    });
    const { modelRuntime } = liveSession(env, ref);
    const target = modelRuntime.getModel(MODELS.codex.provider, MODELS.codex.modelId);
    assert.ok(target);
    modelRuntime.registerVirtualModel({
      provider: "openai",
      id: "router",
      name: "Router",
      route: () => ({ model: target, thinkingLevel: "off" }),
    });
    const router = modelRuntime.getModel("openai", "router");
    assert.ok(router);
    const ask = () =>
      modelRuntime.completeSimple(router, {
        messages: [{ role: "user", content: "side", timestamp: 0 }],
      });
    env.answer = async () => ({ status: 200, headers: codex("10", "false") });
    assert.equal((await ask()).stopReason, "stop");
    env.answer = async () => ({ status: 200, headers: codex("100", "true") });
    assert.equal((await ask()).errorMessage, mismatch("Plan", "OpenAI", "Extra usage"));
    assert.equal(env.requests.length, 2);
  } finally {
    await env.close();
  }
});

await test("a side request is checked however the extension sends it", async () => {
  const env = await setup();
  try {
    const { ref } = await env.create("codex", "plan");
    const { modelRuntime } = liveSession(env, ref);
    const model = modelRuntime.getModel(MODELS.codex.provider, MODELS.codex.modelId);
    assert.ok(model);
    env.answer = async () => ({ status: 200, headers: codex("100", "true") });
    const text = mismatch("Plan", "OpenAI", "Extra usage");
    // Codex reports its billing only over SSE.
    const simple = await sideRequest(env, ref, "codex", { transport: "auto" });
    assert.equal(simple.errorMessage, text);
    const other = await env.create("codex", "plan");
    const full = await liveSession(env, other.ref).modelRuntime.complete(model, {
      messages: [{ role: "user", content: "side", timestamp: 0 }],
    });
    assert.equal(full.errorMessage, text);
    assert.equal(env.requests.length, 2);
  } finally {
    await env.close();
  }
});
