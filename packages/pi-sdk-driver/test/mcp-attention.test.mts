import assert from "node:assert/strict";
import test from "node:test";
import { createCodemodeExtension } from "@earendil-works/pi-coding-agent";
import {
  createMcpAttentionExtension,
  REQUEST_MCP_SERVER_TOOL,
  type McpAttentionHost,
} from "../dist/mcp-attention.js";

type Handler = (event: unknown, context: unknown) => Promise<unknown> | unknown;
interface FakeTool {
  readonly name: string;
  readonly defaultActive?: boolean;
  execute(
    id: string,
    params: unknown,
    signal: AbortSignal,
    onUpdate: unknown,
    context: unknown,
  ): Promise<{ content: { text: string }[] }>;
}

/** pi's own codemode tool, so a change in what it reports shows up here. */
async function realCodemodeTool(): Promise<{ name: string }> {
  const registered: { name: string }[] = [];
  const pi = new Proxy(
    { registerTool: (tool: { name: string }) => registered.push(tool) },
    {
      get: (target, key) =>
        key in target ? (Reflect.get(target, key) as unknown) : () => undefined,
    },
  );
  await createCodemodeExtension()(pi as never);
  return registered.find((tool) => tool.name === "codemode")!;
}

async function setUp(host: Partial<McpAttentionHost> = {}) {
  const handlers = new Map<string, Handler>();
  const tools = new Map<string, FakeTool>();
  let active = ["tool_search", "codemode"];
  const known = [
    { name: "tool_search", reachesTools: () => "all" },
    await realCodemodeTool(),
    { name: "bash" },
  ] as { name: string; reachesTools?: (input: { code: string }) => unknown }[];
  const pi = {
    on: (name: string, handler: Handler) => handlers.set(name, handler),
    registerTool: (tool: FakeTool) => tools.set(tool.name, tool),
    getAllTools: () => known,
    getActiveTools: () => active,
    setActiveTools: (names: string[]) => {
      active = names;
    },
  };
  const fullHost: McpAttentionHost = {
    wait: async () => ({}),
    hint: async () => undefined,
    request: async () => ({ text: "ok", more: false }),
    ...host,
  };
  await createMcpAttentionExtension({
    workspace: { workspaceId: "w", path: "/w", displayName: "w" } as never,
    host: fullHost,
  })(pi as never);
  const context = {
    sessionManager: { getSessionId: () => "s" },
    signal: new AbortController().signal,
  };
  return {
    handlers,
    tools,
    context,
    isActive: () => active.includes(REQUEST_MCP_SERVER_TOOL),
    result: (toolName: string, input: unknown) =>
      Promise.resolve(
        handlers.get("tool_result")!(
          { toolName, input, content: [{ type: "text", text: "found" }] },
          context,
        ),
      ) as Promise<{ content: { text: string }[] } | undefined>,
  };
}

await test("the hint and the request tool appear only while a server needs attention", async () => {
  let hint: string | undefined;
  const rig = await setUp({ hint: async () => hint });
  assert.equal(rig.tools.get(REQUEST_MCP_SERVER_TOOL)?.defaultActive, false);

  assert.equal(await rig.result("tool_search", { query: "x" }), undefined);
  assert.equal(rig.isActive(), false);

  hint = "HINT TEXT";
  const withHint = await rig.result("tool_search", { query: "x" });
  assert.deepEqual(
    withHint?.content.map((part) => part.text),
    ["found", "\n\nHINT TEXT"],
  );
  assert.equal(rig.isActive(), true);

  await Promise.resolve(rig.handlers.get("before_agent_start")!({}, rig.context));
  assert.equal(rig.isActive(), false);

  const localRead = 'return await tools.read({path:"docs/api/README.md"});';
  assert.equal(await rig.result("codemode", { code: localRead }), undefined);
  assert.equal(rig.isActive(), false);

  const searching = await rig.result("codemode", { code: "return await searchTools('x')" });
  assert.equal(searching?.content.at(-1)?.text, "\n\nHINT TEXT");
  assert.equal(rig.isActive(), true);
  const lookup = await rig.result("codemode", { code: 'return await api({query:"echo"});' });
  assert.equal(lookup?.content.at(-1)?.text, "\n\nHINT TEXT");

  assert.equal(await rig.result("codemode", { code: "return await tools.read({})" }), undefined);
  assert.equal(rig.isActive(), true);

  const request = rig.tools.get(REQUEST_MCP_SERVER_TOOL)!;
  const answer = await request.execute(
    "id",
    { server: "srv" },
    new AbortController().signal,
    undefined,
    rig.context,
  );
  assert.equal(answer.content[0].text, "ok");
  assert.equal(rig.isActive(), false);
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

await test("a non-search result turns request_mcp_server off once no open row is left", async () => {
  let hint: string | undefined = "HINT";
  let hintCalls = 0;
  const rig = await setUp({
    hint: async () => {
      hintCalls += 1;
      return hint;
    },
  });
  await rig.result("tool_search", { query: "x" });
  assert.equal(rig.isActive(), true);

  assert.equal(await rig.result("bash", {}), undefined);
  assert.equal(rig.isActive(), true);

  hint = undefined;
  assert.equal(await rig.result("bash", {}), undefined);
  assert.equal(rig.isActive(), false);

  const calls = hintCalls;
  assert.equal(await rig.result("bash", {}), undefined);
  assert.equal(hintCalls, calls);
});
