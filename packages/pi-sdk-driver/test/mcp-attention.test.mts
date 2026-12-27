import assert from "node:assert/strict";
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
  assert.equal((await rig.startRun())?.content, "LIST B");
  hint = undefined;
  assert.equal((await rig.startRun())?.content, NO_MCP_ATTENTION_TEXT);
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
