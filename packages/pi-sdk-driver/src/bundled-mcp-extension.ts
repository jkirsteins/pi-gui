import type { InlineExtension, McpServerConfig } from "@earendil-works/pi-coding-agent";

/** An MCP server the app adds to every session, as `pi.registerMcpServer()` takes it. */
export interface BundledMcpServer {
  readonly name: string;
  readonly config: McpServerConfig;
}

/** The bundled servers that are switched on; read each time a session loads or reloads. */
export type BundledMcpServers = () => readonly BundledMcpServer[];

/**
 * Registers the app's bundled MCP servers with `pi.registerMcpServer()`, so pi's `mcp` extension
 * connects them next to the `mcp.json` servers. pi gives an `mcp.json` server of the same name
 * precedence. Registrations are not saved, so every load registers again with the current list.
 */
export function bundledMcpExtension(servers: BundledMcpServers): InlineExtension {
  return {
    name: "pi-gui-bundled-mcp",
    hidden: true,
    factory: (pi) => {
      for (const server of servers()) {
        try {
          pi.registerMcpServer(server.name, server.config);
        } catch (error) {
          console.warn(`[pi-gui] bundled MCP server "${server.name}" not registered:`, error);
        }
      }
    },
  };
}
