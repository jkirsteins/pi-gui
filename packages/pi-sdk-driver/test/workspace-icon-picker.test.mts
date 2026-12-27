import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pickWorkspaceIcon } from "../dist/workspace-icon-picker.js";
import {
  WORKSPACE_ICON_INSTRUCTION,
  WORKSPACE_ICON_SYSTEM_PROMPT,
} from "../dist/workspace-icon-prompt.js";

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

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part: unknown) =>
      typeof part === "object" && part ? String((part as { text?: unknown }).text ?? "") : "",
    )
    .join("");
}

/** Records every chat request and answers with `answer(model id)`. */
async function startTitleServer(answer: (model: string) => string): Promise<TitleServer> {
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
      chunk({ role: "assistant", content: answer(payload.model) }, null);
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
  answer: (model: string) => string,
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
  const server = await startTitleServer(answer);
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

const CANDIDATES = [
  "public/favicon.ico",
  "ios/App/Assets.xcassets/AppIcon.appiconset/icon-1024.png",
  "docs/logo.png",
];

await test("the request holds the project name and candidate paths only, and an exact answer is returned", async () => {
  await withTitleEnvironment(
    ["anthropic"],
    () => CANDIDATES[1]!,
    async (context) => {
      const picked = await pickWorkspaceIcon(
        context.workspace,
        { projectName: "Wordlike", candidates: CANDIDATES },
        { agentDir: context.agentDir },
      );

      assert.equal(picked, CANDIDATES[1]);
      assert.equal(context.server.requests.length, 1);
      const request = context.server.requests[0]!;
      assert.equal(
        request.system
          .replace(/\n\n<model>\n[\s\S]*?\n<\/model>/, "")
          .replace(/\n\n<cwd>\n[\s\S]*\n<\/cwd>$/, ""),
        WORKSPACE_ICON_SYSTEM_PROMPT,
      );
      assert.ok(request.user.includes(WORKSPACE_ICON_INSTRUCTION));
      assert.ok(request.user.includes("Wordlike"));
      for (const candidate of CANDIDATES) assert.ok(request.user.includes(candidate));
      assert.ok(!request.user.includes(context.agentDir), "no workspace path is sent");
    },
  );
});

await test("an answer that is not a candidate returns null", async () => {
  await withTitleEnvironment(
    ["anthropic"],
    () => "not/a/candidate.png",
    async (context) => {
      const picked = await pickWorkspaceIcon(
        context.workspace,
        { projectName: "Wordlike", candidates: CANDIDATES },
        { agentDir: context.agentDir },
      );

      assert.equal(picked, null);
      assert.equal(context.server.requests.length, 1);
    },
  );
});

await test("a trimmed exact candidate answer is accepted", async () => {
  await withTitleEnvironment(
    ["anthropic"],
    () => `  ${CANDIDATES[2]}\n`,
    async (context) => {
      const picked = await pickWorkspaceIcon(
        context.workspace,
        { projectName: "Wordlike", candidates: CANDIDATES },
        { agentDir: context.agentDir },
      );

      assert.equal(picked, CANDIDATES[2]);
    },
  );
});

await test("no usable model returns null without a request", async () => {
  await withTitleEnvironment(
    [],
    () => CANDIDATES[0]!,
    async (context) => {
      const picked = await pickWorkspaceIcon(
        context.workspace,
        { projectName: "Wordlike", candidates: CANDIDATES },
        { agentDir: context.agentDir },
      );

      assert.equal(picked, null);
      assert.deepEqual(context.server.requests, []);
      assert.equal(context.warnings.length, 1);
      assert.match(context.warnings[0] ?? "", /no usable title model/);
    },
  );
});
