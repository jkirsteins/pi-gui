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

await test("the bridge tool server keeps serving every tool after tools are added", async () => {
  const piRequire = createRequire(
    fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent")),
  );
  const { createJiti } = piRequire("jiti") as JitiModule;
  const bridgeSrc = dirname(bundledClaudeBridge().extensionPath);
  const { createToolServer } = await createJiti(import.meta.url).import<ToolServerModule>(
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
