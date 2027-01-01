import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zstdDecompressSync } from "node:zlib";
import { generateThreadTitle } from "../dist/thread-title-generator.js";
import { summarizeThreadActivity } from "../dist/thread-activity-summarizer.js";
import { refinePrompt } from "../dist/prompt-refiner.js";
import { pickWorkspaceIcon } from "../dist/workspace-icon-picker.js";

const ANTHROPIC_KEY = "sk-ant-api03-SMALLKEY";
const OPENAI_KEY = "sk-openai-SMALLKEY";
const ANTHROPIC_PLAN = "sk-ant-oat01-SMALLPLAN";
const CODEX_PLAN = [
  Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url"),
  Buffer.from(
    JSON.stringify({ "https://api.openai.com/auth": { chatgpt_account_id: "acct-small" } }),
  ).toString("base64url"),
  "sig",
].join(".");

type Billing = "plan" | "extra_usage" | "api";
interface Pick {
  readonly provider: string;
  readonly modelId: string;
  readonly billing?: Billing;
}

interface Recorded {
  readonly path: string;
  readonly model: string;
  readonly xApiKey: string | undefined;
  readonly authorization: string | undefined;
}

const oauth = (access: string) => ({
  type: "oauth",
  access,
  refresh: "refresh-unused",
  expires: Date.now() + 86_400_000,
});

const PLAN_AUTH = { anthropic: oauth(ANTHROPIC_PLAN), "openai-codex": oauth(CODEX_PLAN) };
const KEYS: Record<string, string> = { anthropic: ANTHROPIC_KEY, openai: OPENAI_KEY };

/** Records every request and answers 400, which no SDK retries. */
async function setup(auth: object, keys: Record<string, string>) {
  const requests: Recorded[] = [];
  let upgrades = 0;
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const raw = Buffer.concat(chunks);
      const body =
        request.headers["content-encoding"] === "zstd" ? zstdDecompressSync(raw) : raw;
      requests.push({
        path: request.url ?? "",
        model: String((JSON.parse(body.toString() || "{}") as { model?: unknown }).model),
        xApiKey: request.headers["x-api-key"] as string | undefined,
        authorization: request.headers.authorization,
      });
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { message: "stub failure" } }));
    });
  });
  server.on("upgrade", (_request, socket) => {
    upgrades += 1;
    socket.destroy();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const agentDir = await mkdtemp(join(tmpdir(), "pi-gui-small-billing-"));
  await writeFile(join(agentDir, "auth.json"), JSON.stringify(auth));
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
  const savedEnv = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (key.endsWith("_API_KEY") || /^ANTHROPIC_(OAUTH|AUTH)_TOKEN$/.test(key)) {
      delete process.env[key];
    }
  }
  const deps = { agentDir, providerApiKey: (id: string) => keys[id] };
  const workspace = { workspaceId: "small", path: agentDir };
  return {
    requests,
    upgrades: () => upgrades,
    calls: (pick: Pick) => ({
      title: () => generateThreadTitle(workspace, { prompt: "Fix it", model: pick }, deps),
      summary: () => summarizeThreadActivity({ title: "T", excerpt: "E", model: pick }, deps),
      refine: () => refinePrompt({ draft: "do it", model: pick }, deps),
      icon: () =>
        pickWorkspaceIcon(
          workspace,
          { projectName: "p", candidates: ["a.png", "b.png"], model: pick },
          deps,
        ),
    }),
    close: async () => {
      Object.assign(process.env, savedEnv);
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(agentDir, { recursive: true, force: true });
    },
  };
}

const CASES: readonly {
  pick: Pick;
  credential: { xApiKey: string | undefined; authorization: string | undefined };
  titleModel: string;
  smallModel: string;
}[] = (() => {
  const haiku = { provider: "anthropic", modelId: "claude-haiku-4-5" };
  const small = { titleModel: "claude-haiku-4-5", smallModel: "claude-haiku-5-5" };
  const key = { xApiKey: ANTHROPIC_KEY, authorization: undefined };
  const plan = { xApiKey: undefined, authorization: `Bearer ${ANTHROPIC_PLAN}` };
  return [
    { pick: { ...haiku, billing: "api" }, credential: key, ...small },
    { pick: { ...haiku, billing: "plan" }, credential: plan, ...small },
    { pick: { ...haiku, billing: "extra_usage" }, credential: plan, ...small },
    { pick: haiku, credential: plan, ...small },
    {
      pick: { provider: "claude-bridge", modelId: "claude-opus-5-6" },
      credential: plan,
      titleModel: "claude-haiku-5-5",
      smallModel: "claude-haiku-5-5",
    },
    {
      pick: { provider: "openai", modelId: "gpt-5.4", billing: "api" },
      credential: { xApiKey: undefined, authorization: `Bearer ${OPENAI_KEY}` },
      titleModel: "gpt-5.4",
      smallModel: "gpt-5.4-mini",
    },
    {
      pick: { provider: "openai-codex", modelId: "gpt-6-sol", billing: "plan" },
      credential: { xApiKey: undefined, authorization: `Bearer ${CODEX_PLAN}` },
      titleModel: "gpt-6-sol",
      smallModel: "gpt-6-luna",
    },
  ] as const;
})();

await test("each small request uses the credential of its pick", async () => {
  const env = await setup(PLAN_AUTH, KEYS);
  try {
    for (const { pick, credential, titleModel, smallModel } of CASES) {
      for (const [name, call] of Object.entries(env.calls(pick))) {
        env.requests.length = 0;
        await call();
        const label = `${name} for ${pick.provider}/${pick.billing ?? "none"}`;
        assert.equal(env.requests.length, 1, label);
        const [request] = env.requests;
        assert.equal(request!.xApiKey, credential.xApiKey, label);
        assert.equal(request!.authorization, credential.authorization, label);
        assert.equal(request!.model, name === "title" ? titleModel : smallModel, label);
      }
    }
    assert.equal(env.upgrades(), 0);
  } finally {
    await env.close();
  }
});

await test("without the credential of its pick a small request sends nothing", async () => {
  const claude = "Claude Pro/Max";
  const signIn = (plan: string) =>
    `This thread bills to your ${plan} plan, but you are not signed in to it. Sign in under Settings > Providers.`;
  const noKey = (maker: string) =>
    `This thread bills to an API key, but no ${maker} API key is set. Add one under Settings > Providers.`;
  const chatGpt =
    'This thread uses "Sign in with ChatGPT", and this app cannot confirm how that is billed. Pick a model again to choose the billing.';
  const haiku = { provider: "anthropic", modelId: "claude-haiku-4-5" };
  const gpt = { provider: "openai", modelId: "gpt-5.4" };
  const runs: readonly [object, Record<string, string>, readonly [Pick, string][]][] = [
    [
      {},
      KEYS,
      [
        [{ ...haiku, billing: "plan" }, signIn(claude)],
        [{ ...haiku, billing: "extra_usage" }, signIn(claude)],
        [{ provider: "claude-bridge", modelId: "claude-opus-5-6" }, signIn(claude)],
        [
          { provider: "openai-codex", modelId: "gpt-6-sol", billing: "plan" },
          signIn("ChatGPT Plus/Pro"),
        ],
        [{ ...gpt, billing: "plan" }, chatGpt],
      ],
    ],
    [
      PLAN_AUTH,
      {},
      [
        [{ ...haiku, billing: "api" }, noKey("Anthropic")],
        [{ ...gpt, billing: "api" }, noKey("OpenAI")],
      ],
    ],
  ];
  for (const [auth, keys, cases] of runs) {
    const env = await setup(auth, keys);
    try {
      for (const [pick, missing] of cases) {
        const calls = env.calls(pick);
        const label = `${pick.provider}/${pick.billing ?? "none"}`;
        assert.equal(await calls.title(), null, label);
        assert.equal(await calls.summary(), null, label);
        assert.equal(await calls.icon(), null, label);
        assert.deepEqual(await calls.refine(), { ok: false, reason: "no-model", missing }, label);
      }
      assert.equal(env.requests.length, 0);
      assert.equal(env.upgrades(), 0);
    } finally {
      await env.close();
    }
  }
});
