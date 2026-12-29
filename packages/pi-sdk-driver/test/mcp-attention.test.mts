import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAgentSession,
  createCodemodeExtension,
  DefaultResourceLoader,
  SessionManager,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import test from "node:test";
import {
  createMcpAttentionExtension,
  MCP_ATTENTION_MESSAGE,
  NO_MCP_ATTENTION_TEXT,
  REQUEST_MCP_SERVER_TOOL,
  type McpAttentionHost,
} from "../dist/mcp-attention.js";

type Handler = (event: unknown, context: unknown) => Promise<unknown> | unknown;
interface FakeTool {
  readonly name: string;
  readonly defaultActive?: boolean;
  readonly exposure?: string;
  readonly description: string;
  execute(
    id: string,
    params: unknown,
    signal: AbortSignal,
    onUpdate: unknown,
    context: unknown,
  ): Promise<{ content: { text: string }[] }>;
}

async function setUp(host: Partial<McpAttentionHost> = {}) {
  const handlers = new Map<string, Handler>();
  const tools = new Map<string, FakeTool>();
  const known = [{ name: "tool_search", reachesTools: () => "all" }, { name: "bash" }];
  const branch: { type: string; customType?: string; content?: unknown }[] = [];
  const pi = {
    on: (name: string, handler: Handler) => handlers.set(name, handler),
    registerTool: (tool: FakeTool) => tools.set(tool.name, tool),
    getAllTools: () => known,
  };
  const fullHost: McpAttentionHost = {
    wait: async () => ({}),
    hint: async () => undefined,
    request: async () => ({ text: "ok" }),
    ...host,
  };
  await createMcpAttentionExtension({
    workspace: { workspaceId: "w", path: "/w", displayName: "w" } as never,
    host: fullHost,
  })(pi as never);
  const context = {
    sessionManager: { getSessionId: () => "s", getBranch: () => branch },
    signal: new AbortController().signal,
  };
  return {
    handlers,
    tools,
    context,
    /** Starts a run and keeps the note it adds on the branch, as pi does. */
    startRun: async () => {
      const result = (await handlers.get("before_agent_start")!({}, context)) as
        { message: { customType: string; content: string; display: boolean } } | undefined;
      if (result) branch.push({ type: "custom_message", ...result.message });
      return result?.message;
    },
  };
}

await test("request_mcp_server is always declared and a note tells the agent when the servers that need the user change", async () => {
  let hint: string | undefined;
  let fails = false;
  const rig = await setUp({
    hint: async () => {
      if (fails) throw new Error("main is gone");
      return hint;
    },
    request: async ({ server }) => ({ text: `answer for ${server}` }),
  });
  const tool = rig.tools.get(REQUEST_MCP_SERVER_TOOL)!;
  assert.equal(tool.defaultActive, undefined);
  assert.equal(tool.exposure, "model-only");
  assert.ok(tool.description.includes(MCP_ATTENTION_MESSAGE));
  assert.equal(rig.handlers.has("tool_result"), false);

  assert.equal(await rig.startRun(), undefined);
  hint = "LIST A";
  assert.deepEqual(await rig.startRun(), {
    customType: MCP_ATTENTION_MESSAGE,
    content: "LIST A",
    display: false,
  });
  assert.equal(await rig.startRun(), undefined);
  hint = "LIST B";
  assert.deepEqual(await rig.startRun(), {
    customType: MCP_ATTENTION_MESSAGE,
    content: "LIST B",
    display: false,
  });
  hint = undefined;
  assert.deepEqual(await rig.startRun(), {
    customType: MCP_ATTENTION_MESSAGE,
    content: NO_MCP_ATTENTION_TEXT,
    display: false,
  });
  assert.equal(await rig.startRun(), undefined);
  fails = true;
  assert.equal(await rig.startRun(), undefined);

  const answer = await tool.execute(
    "id",
    { server: "srv" },
    new AbortController().signal,
    undefined,
    rig.context,
  );
  assert.equal(answer.content[0]!.text, "answer for srv");
});

await test("a call that names no server runs, a held call gets the block text", async () => {
  const seen: string[] = [];
  const rig = await setUp({
    wait: async (request) => {
      seen.push(request.toolName);
      return request.toolName === "mcp__srv__echo" ? { block: "not available" } : {};
    },
  });
  const call = (toolName: string) =>
    Promise.resolve(rig.handlers.get("tool_call")!({ toolName, input: {} }, rig.context));
  assert.equal(await call("bash"), undefined);
  assert.equal(await call("tool_search"), undefined);
  assert.deepEqual(await call("mcp__srv__echo"), { block: true, reason: "not available" });
  assert.deepEqual(seen, ["tool_search", "mcp__srv__echo"]);
});

await test("a pi session declares request_mcp_server to the model in codemode mode on and only", async () => {
  const requests: { tools?: { function: { name: string } }[]; messages: unknown[] }[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString()));
    request.on("end", () => {
      requests.push(JSON.parse(body) as (typeof requests)[number]);
      const chunk = (delta: object, finishReason: string | null) =>
        `data: ${JSON.stringify({ id: "r", model: "fixture", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: finishReason }] })}\n\n`;
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.end(
        chunk({ role: "assistant", content: "ok" }, null) + chunk({}, "stop") + "data: [DONE]\n\n",
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  try {
    for (const mode of ["on", "only"] as const) {
      const root = await mkdtemp(join(tmpdir(), "mcp-attention-declared-"));
      const cwd = join(root, "work");
      const agentDir = join(root, "agent");
      await mkdir(cwd);
      await mkdir(agentDir);
      await writeFile(join(agentDir, "auth.json"), "{}");
      await writeFile(
        join(agentDir, "models.json"),
        JSON.stringify({
          providers: {
            fixture: {
              api: "openai-completions",
              baseUrl: `http://127.0.0.1:${port}/v1`,
              apiKey: "unused",
              models: [{ id: "fixture" }],
            },
          },
        }),
      );
      const settingsManager = SettingsManager.inMemory({
        defaultProvider: "fixture",
        defaultModel: "fixture",
        codemode: { mode },
        defaultTools: ["+codemode"],
        retry: { enabled: false },
      } as never);
      const attention = createMcpAttentionExtension({
        workspace: { workspaceId: "w", path: cwd, displayName: "w" } as never,
        host: {
          hint: async () => "- oauth (needs sign-in)",
          request: async () => ({ text: "unused" }),
          wait: async () => ({}),
        },
      });
      const resourceLoader = new DefaultResourceLoader({
        cwd,
        agentDir,
        settingsManager,
        extensionFactories: [createCodemodeExtension(), attention],
      });
      await resourceLoader.reload();
      const { session } = await createAgentSession({
        cwd,
        agentDir,
        settingsManager,
        resourceLoader,
        sessionManager: SessionManager.inMemory(),
      });
      try {
        await session.bindExtensions({});
        await session.prompt("hello");
        const payload = requests.at(-1)!;
        const tools = (payload.tools ?? []).map((tool) => tool.function.name);
        assert.ok(
          tools.includes(REQUEST_MCP_SERVER_TOOL),
          `mode ${mode} declares it: ${tools.join(",")}`,
        );
        assert.ok(JSON.stringify(payload.messages).includes("oauth (needs sign-in)"), mode);
      } finally {
        session.dispose();
      }
    }
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
