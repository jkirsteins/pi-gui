import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { refinePrompt } from "../dist/prompt-refiner.js";
import {
  PROMPT_REFINE_INSTRUCTION,
  PROMPT_REFINE_SYSTEM_PROMPT,
} from "../dist/prompt-refine-prompt.js";

interface TitleRequest {
  readonly model: string;
  readonly system: string;
  readonly user: string;
  readonly messages: unknown[];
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
type Reply = string | number | { readonly cutAfter: string } | { readonly toolCall: string };

async function startTitleServer(answer: (model: string) => Reply): Promise<TitleServer> {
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
        messages: payload.messages,
      });
      const reply = answer(payload.model);
      if (typeof reply === "number") {
        response.writeHead(reply, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: { message: "stub failure" } }));
        return;
      }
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
      if (typeof reply === "object" && "cutAfter" in reply) {
        response.flushHeaders();
        response.write(
          `data: ${JSON.stringify({
            id: "title",
            object: "chat.completion.chunk",
            model: payload.model,
            choices: [
              {
                index: 0,
                delta: { role: "assistant", content: reply.cutAfter },
                finish_reason: null,
              },
            ],
          })}\n\n`,
          () => response.socket?.end(),
        );
        return;
      }
      if (typeof reply === "object") {
        chunk(
          {
            role: "assistant",
            tool_calls: [
              {
                index: 0,
                id: "call-1",
                type: "function",
                function: { name: reply.toolCall, arguments: "{}" },
              },
            ],
          },
          null,
        );
        chunk({}, "tool_calls");
        response.end("data: [DONE]\n\n");
        return;
      }
      chunk({ role: "assistant", content: reply }, null);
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
  const agentDir = await mkdtemp(join(tmpdir(), "pi-gui-refine-"));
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
  answer: (model: string) => Reply,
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

const DRAFT = "add a refine button to src/app.ts";
const SPACED_DRAFT = "  add a refine button to src/app.ts  ";

await test("a refine request goes to the cheap model with the guidance from prompt-refine-prompt", async () => {
  await withTitleEnvironment(
    ["anthropic", "openai"],
    () => JSON.stringify({ prompt: "Goal: x", questions: [] }),
    async (context) => {
      const draft = SPACED_DRAFT;
      await refinePrompt({ draft }, { agentDir: context.agentDir });

      assert.equal(context.server.requests.length, 1);
      const request = context.server.requests[0]!;
      assert.equal(request.model, "claude-haiku-5-5");
      assert.deepEqual(request.messages, [
        { role: "system", content: PROMPT_REFINE_SYSTEM_PROMPT },
        {
          role: "user",
          content: [PROMPT_REFINE_INSTRUCTION, "", "<user_message>", draft, "</user_message>"].join(
            "\n",
          ),
        },
      ]);
      for (const text of [
        "Keep the user's intent",
        "Do not add requirements",
        "Keep every file name, path, identifier",
        "Keep it short",
        "Goal:",
        "Done when:",
        "Scope:",
        "at most 3 questions",
      ]) {
        assert.ok(PROMPT_REFINE_SYSTEM_PROMPT.includes(text), text);
      }
    },
  );
});

await test("a fenced answer gives the refined prompt and the first 3 questions", async () => {
  const questions = [1, 2, 3, 4].map((n) => ({
    question: `Question ${n}?`,
    options: [`a${n}`, `b${n}`],
  }));
  await withTitleEnvironment(
    ["anthropic"],
    () =>
      "```json\n" + JSON.stringify({ prompt: "Goal: add a Refine button.", questions }) + "\n```",
    async (context) => {
      const result = await refinePrompt({ draft: DRAFT }, { agentDir: context.agentDir });

      assert.deepEqual(result, {
        ok: true,
        prompt: "Goal: add a Refine button.",
        questions: questions.slice(0, 3),
      });
    },
  );
});

await test("an unusable answer is a failure", async () => {
  const replies: Reply[] = [
    "Sure, here is a better prompt.",
    JSON.stringify({ questions: [] }),
    500,
    { cutAfter: JSON.stringify({ prompt: "Goal: x", questions: [] }) },
    { toolCall: "read" },
  ];
  let index = 0;
  await withTitleEnvironment(
    ["anthropic"],
    () => replies[index++]!,
    async (context) => {
      for (let i = 0; i < replies.length; i += 1) {
        const result = await refinePrompt({ draft: DRAFT }, { agentDir: context.agentDir });
        assert.deepEqual(result, { ok: false, reason: "failed" }, `reply ${i}`);
        assert.equal(context.server.requests.length, i + 1, `requests after reply ${i}`);
      }
    },
  );
});

await test("no credentials is a no-model result without a request", async () => {
  await withTitleEnvironment(
    [],
    () => "{}",
    async (context) => {
      const result = await refinePrompt({ draft: DRAFT }, { agentDir: context.agentDir });
      assert.deepEqual(result, { ok: false, reason: "no-model" });
      assert.deepEqual(context.server.requests, []);
    },
  );
});
