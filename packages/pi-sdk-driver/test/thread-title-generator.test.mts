import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateThreadTitle } from "../dist/thread-title-generator.js";
import {
  THREAD_TITLE_INSTRUCTION,
  THREAD_TITLE_SYSTEM_PROMPT,
} from "../dist/thread-title-prompt.js";

interface TitleRequest {
  readonly model: string;
  readonly system: string;
  readonly user: string;
}

interface TitleServer {
  readonly baseUrl: string;
  readonly requests: TitleRequest[];
  readonly close: () => Promise<void>;
}

const FIRST_PROMPT = "Fix the flaky checkout test in ABC-123";

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part: unknown) =>
      typeof part === "object" && part ? String((part as { text?: unknown }).text ?? "") : "",
    )
    .join("");
}

/** Records every chat request and answers with "Title from <model id>". */
async function startTitleServer(): Promise<TitleServer> {
  const requests: TitleRequest[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => {
      body += chunk.toString();
    });
    request.on("end", () => {
      const payload = JSON.parse(body) as {
        model: string;
        messages: { role: string; content: unknown }[];
      };
      const textOf = (roles: string[]) =>
        payload.messages
          .filter((message) => roles.includes(message.role))
          .map((message) => contentText(message.content))
          .join("\n");
      requests.push({
        model: payload.model,
        system: textOf(["system", "developer"]),
        user: textOf(["user"]),
      });
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      const chunk = (delta: unknown, finishReason: string | null) =>
        response.write(
          `data: ${JSON.stringify({
            id: "title",
            object: "chat.completion.chunk",
            model: payload.model,
            choices: [{ index: 0, delta, finish_reason: finishReason }],
          })}\n\n`,
        );
      chunk({ role: "assistant", content: `Title from ${payload.model}` }, null);
      chunk({}, "stop");
      response.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    requests,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

const MODEL_IDS_BY_PROVIDER: Record<string, string[]> = {
  anthropic: ["claude-haiku-5-5"],
  openai: ["gpt-5.4-mini"],
  google: ["gemini-flash-latest"],
  "github-copilot": ["claude-haiku-5.5"],
  "local-selected": ["local-model"],
  "amazon-bedrock": ["bedrock-local"],
};

/**
 * Routes every provider in `MODEL_IDS_BY_PROVIDER` to the local server through models.json, so a
 * request that goes to a provider shows up on the server whatever its credentials say.
 * Credentials come only from `credentialed` providers in auth.json.
 */
async function createAgentDir(baseUrl: string, credentialed: readonly string[]): Promise<string> {
  const agentDir = await mkdtemp(join(tmpdir(), "pi-gui-title-"));
  await mkdir(agentDir, { recursive: true });
  const auth = Object.fromEntries(
    credentialed.map((provider) => [provider, { type: "api_key", key: "test-key" }]),
  );
  await writeFile(join(agentDir, "auth.json"), JSON.stringify(auth));
  const providers = Object.fromEntries(
    Object.entries(MODEL_IDS_BY_PROVIDER).map(([provider, ids]) => [
      provider,
      {
        baseUrl,
        api: "openai-completions",
        headers: { Authorization: "Bearer local" },
        models: ids.map((id) => ({
          id,
          name: id,
          reasoning: false,
          input: ["text"],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 128000,
          maxTokens: 4096,
        })),
      },
    ]),
  );
  await writeFile(join(agentDir, "models.json"), JSON.stringify({ providers }));
  return agentDir;
}

function isProviderAuthEnvVar(key: string): boolean {
  return (
    key.endsWith("_API_KEY") ||
    ["ANTHROPIC_OAUTH_TOKEN", "COPILOT_GITHUB_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"].includes(key)
  );
}

async function withTitleEnvironment(
  credentialed: readonly string[],
  run: (context: {
    agentDir: string;
    server: TitleServer;
    warnings: string[];
    workspace: { workspaceId: string; path: string };
  }) => Promise<void>,
): Promise<void> {
  const savedEnv = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (isProviderAuthEnvVar(key)) delete process.env[key];
  }
  const savedWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(" "));
  };
  const server = await startTitleServer();
  const agentDir = await createAgentDir(server.baseUrl, credentialed);
  try {
    await run({
      agentDir,
      server,
      warnings,
      workspace: { workspaceId: "title-workspace", path: agentDir },
    });
  } finally {
    console.warn = savedWarn;
    process.env = savedEnv;
    await server.close();
    await rm(agentDir, { recursive: true, force: true });
  }
}

await test("a usable selected model is used without fallback", async () => {
  await withTitleEnvironment(["local-selected", "anthropic"], async (context) => {
    const title = await generateThreadTitle(
      context.workspace,
      { prompt: FIRST_PROMPT, model: { provider: "local-selected", modelId: "local-model" } },
      { agentDir: context.agentDir },
    );

    assert.equal(title, "Title from local-model");
    assert.deepEqual(
      context.server.requests.map((request) => request.model),
      ["local-model"],
    );
    assert.deepEqual(context.warnings, []);
  });
});

await test("a selected model with environment credentials is used without fallback", async () => {
  await withTitleEnvironment(["anthropic"], async (context) => {
    // Ambient credentials: pi accepts AWS_PROFILE for amazon-bedrock but exposes no API key for it.
    process.env.AWS_PROFILE = "title-generator-test";
    const title = await generateThreadTitle(
      context.workspace,
      { prompt: FIRST_PROMPT, model: { provider: "amazon-bedrock", modelId: "bedrock-local" } },
      { agentDir: context.agentDir },
    );

    assert.equal(title, "Title from bedrock-local");
    assert.deepEqual(
      context.server.requests.map((request) => request.model),
      ["bedrock-local"],
    );
    assert.deepEqual(context.warnings, []);
  });
});

await test("an unknown selected model falls back to the first fallback model with credentials", async () => {
  await withTitleEnvironment(["anthropic", "openai"], async (context) => {
    const title = await generateThreadTitle(
      context.workspace,
      { prompt: FIRST_PROMPT, model: { provider: "claude-bridge", modelId: "claude-opus-5-5" } },
      { agentDir: context.agentDir },
    );

    assert.equal(title, "Title from claude-haiku-5-5");
    assert.deepEqual(
      context.server.requests.map((request) => request.model),
      ["claude-haiku-5-5"],
    );
  });
});

await test("fallback skips models without credentials", async () => {
  await withTitleEnvironment(["openai"], async (context) => {
    const title = await generateThreadTitle(
      context.workspace,
      { prompt: FIRST_PROMPT, model: { provider: "claude-bridge", modelId: "claude-opus-5-5" } },
      { agentDir: context.agentDir },
    );

    assert.equal(title, "Title from gpt-5.4-mini");
    assert.deepEqual(
      context.server.requests.map((request) => request.model),
      ["gpt-5.4-mini"],
    );
  });
});

await test("a selected model without credentials falls back", async () => {
  await withTitleEnvironment(["anthropic"], async (context) => {
    const title = await generateThreadTitle(
      context.workspace,
      { prompt: FIRST_PROMPT, model: { provider: "openai", modelId: "gpt-5.4-mini" } },
      { agentDir: context.agentDir },
    );

    assert.equal(title, "Title from claude-haiku-5-5");
    assert.deepEqual(
      context.server.requests.map((request) => request.model),
      ["claude-haiku-5-5"],
    );
  });
});

await test("no usable model returns null and logs the reason", async () => {
  await withTitleEnvironment([], async (context) => {
    const title = await generateThreadTitle(
      context.workspace,
      { prompt: FIRST_PROMPT, model: { provider: "claude-bridge", modelId: "claude-opus-5-5" } },
      { agentDir: context.agentDir },
    );

    assert.equal(title, null);
    assert.deepEqual(context.server.requests, []);
    assert.equal(context.warnings.length, 1);
    assert.match(context.warnings[0] ?? "", /no usable title model/);
    assert.match(context.warnings[0] ?? "", /claude-bridge\/claude-opus-5-5/);
  });
});

await test("the title request uses the guidance from thread-title-prompt", async () => {
  await withTitleEnvironment(["local-selected"], async (context) => {
    await generateThreadTitle(
      context.workspace,
      { prompt: FIRST_PROMPT, model: { provider: "local-selected", modelId: "local-model" } },
      { agentDir: context.agentDir },
    );

    assert.equal(context.server.requests.length, 1);
    const request = context.server.requests[0]!;
    // pi appends its own <cwd> section after the custom system prompt
    assert.equal(
      request.system
        .replace(/\n\n<model>\n[\s\S]*?\n<\/model>/, "")
        .replace(/\n\n<cwd>\n[\s\S]*\n<\/cwd>$/, ""),
      THREAD_TITLE_SYSTEM_PROMPT,
    );
    assert.ok(request.user.includes(THREAD_TITLE_INSTRUCTION));
    assert.ok(request.user.includes(FIRST_PROMPT));
  });
});
