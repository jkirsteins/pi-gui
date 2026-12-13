import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundledClaudeBridge } from "../dist/bundled-claude-bridge.js";

interface ToolDef {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: object;
  readonly handler: (toolCallId: string) => Promise<{ content: { type: "text"; text: string }[] }>;
}
interface ToolServer {
  readonly instance: { connect(transport: unknown): Promise<void> };
  addTools(tools: ToolDef[]): Promise<void>;
}
interface ToolServerModule {
  createToolServer(name: string, tools: ToolDef[]): ToolServer;
}
interface ServedToolsModule {
  syncServedTools(
    state: {
      servedToolNames: Set<string>;
      customToolNameToPi: Map<string, string>;
      customToolNameToSdk: Map<string, string>;
    },
    tools: { name: string }[],
    results: { toolCallId: string; content: { type: "text"; text: string }[] }[],
    searchCallIds: ReadonlySet<string>,
    addTools: (added: { name: string }[]) => Promise<void>,
  ): Promise<void>;
}
interface JitiModule {
  createJiti(url: string): { import<T>(path: string): Promise<T> };
}
interface McpClient {
  connect(transport: unknown): Promise<void>;
  close(): Promise<void>;
  setNotificationHandler(schema: unknown, handler: () => void): void;
  listTools(): Promise<{ tools: { name: string }[] }>;
  callTool(request: {
    name: string;
    arguments: object;
    _meta: object;
  }): Promise<{ content: { text: string }[] }>;
}
interface ClientModule {
  Client: new (info: { name: string; version: string }) => McpClient;
}
interface InMemoryModule {
  InMemoryTransport: { createLinkedPair(): [unknown, unknown] };
}
interface TypesModule {
  ToolListChangedNotificationSchema: unknown;
}

function def(name: string): ToolDef {
  return {
    name,
    description: name,
    inputSchema: { type: "object", properties: {} },
    handler: async (id: string) => ({ content: [{ type: "text", text: `${name}:${id}` }] }),
  };
}

const piRequire = createRequire(
  fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent")),
);
const { createJiti } = piRequire("jiti") as JitiModule;
const jiti = createJiti(import.meta.url);
const bridgeSrc = dirname(bundledClaudeBridge().extensionPath);

await test("the bridge tool server keeps serving every tool after tools are added", async () => {
  const { createToolServer } = await jiti.import<ToolServerModule>(
    join(bridgeSrc, "mcp-server.ts"),
  );
  const bridgeRequire = createRequire(join(bridgeSrc, "..", "package.json"));
  const { Client } = bridgeRequire("@modelcontextprotocol/sdk/client/index.js") as ClientModule;
  const { InMemoryTransport } = bridgeRequire(
    "@modelcontextprotocol/sdk/inMemory.js",
  ) as InMemoryModule;
  const { ToolListChangedNotificationSchema } = bridgeRequire(
    "@modelcontextprotocol/sdk/types.js",
  ) as TypesModule;

  const server = createToolServer("test", [def("a"), def("b")]);
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "1.0.0" });
  client.setNotificationHandler(ToolListChangedNotificationSchema, () => {
    client.listTools().catch(() => undefined);
  });
  await server.instance.connect(serverSide);
  await client.connect(clientSide);
  try {
    await server.addTools([def("c")]);
    const listed = await client.listTools();
    assert.deepEqual(
      listed.tools.map((tool) => tool.name),
      ["a", "b", "c"],
    );
    for (const name of ["b", "c"]) {
      const called = await client.callTool({
        name,
        arguments: {},
        _meta: { "claudecode/toolUseId": `toolu_${name}` },
      });
      assert.equal(called.content[0]?.text, `${name}:toolu_${name}`);
    }
  } finally {
    await client.close();
  }
});

await test("a tool_search result names a reactivated tool by its served name", async () => {
  const { syncServedTools } = await jiti.import<ServedToolsModule>(
    join(bridgeSrc, "served-tools.ts"),
  );
  const state = {
    servedToolNames: new Set(["tool_search", "mcp__vault__open_vault"]),
    customToolNameToPi: new Map<string, string>(),
    customToolNameToSdk: new Map<string, string>(),
  };
  const tools = [{ name: "tool_search" }, { name: "mcp__vault__open_vault" }];
  const searchText =
    "Loaded 1 tool. They are available from your next call:\n- mcp__vault__open_vault: Open the vault.";
  const noteText = "- mcp__vault__open_vault: a literal line";
  const results = [
    { toolCallId: "toolu_search_again", content: [{ type: "text" as const, text: searchText }] },
    { toolCallId: "toolu_note", content: [{ type: "text" as const, text: noteText }] },
  ];
  const addCalls: { name: string }[][] = [];
  await syncServedTools(state, tools, results, new Set(["toolu_search_again"]), async (added) => {
    addCalls.push(added);
  });
  assert.equal(
    results[0]!.content[0]!.text,
    "Loaded 1 tool. They are available from your next call:\n- mcp__custom-tools__mcp__vault__open_vault: Open the vault.",
  );
  assert.equal(results[1]!.content[0]!.text, noteText);
  assert.equal(addCalls.length, 0);
});
