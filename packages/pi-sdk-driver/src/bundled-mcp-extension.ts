import type { InlineExtension, McpServerConfig } from "@earendil-works/pi-coding-agent";

/** How many copies of a shared server run: one for the app, per project, or per thread. */
export type SharedMcpScope = "app" | "project" | "thread";

/** An MCP server the app adds to every session, as `pi.registerMcpServer()` takes it. */
export interface BundledMcpServer {
  readonly name: string;
  readonly config: McpServerConfig;
  /** Set on a local server the app runs once per scope instead of once per session. */
  readonly scope?: SharedMcpScope;
}

/** The bundled servers that are switched on; read each time a session loads or reloads. */
export type BundledMcpServers = () => readonly BundledMcpServer[];

/** Where a session reaches a shared server: the hub's URL and the header that lets it in. */
export interface SharedMcpServerAddress {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
}

/** What an extension offers on pi's event bus as `pi-gui:shared-mcp-server`. */
export interface SharedMcpServerOffer {
  readonly name: string;
  readonly scope: SharedMcpScope;
  readonly project: string;
  readonly config: McpServerConfig;
  /** Called, before `emit` returns, with the address when the app takes the offer. */
  readonly accept: (address: Promise<SharedMcpServerAddress>) => void;
}

export type SharedMcpServerRequest =
  | {
      readonly name: string;
      readonly session: { readonly sessionId: string; readonly cwd: string };
    }
  | { readonly name: string; readonly offer: Omit<SharedMcpServerOffer, "accept"> };

/** The app's answer: the address of the server, or undefined when it does not take the request. */
export type SharedMcpServer = (
  request: SharedMcpServerRequest,
) => Promise<SharedMcpServerAddress> | undefined;

/**
 * Tells the app when the servers behind its shared addresses are lost, for example when the hub
 * exits. The listener runs at once and the app then gives new addresses. Returns how to stop listening.
 */
export type SharedMcpServersLost = (listener: () => void) => () => void;

export const SHARED_MCP_SERVER_EVENT = "pi-gui:shared-mcp-server";
/** Emitted on pi's event bus when shared addresses are lost, so an extension that registered one offers it again. */
export const SHARED_MCP_SERVERS_LOST_EVENT = "pi-gui:shared-mcp-servers-lost";

/**
 * Registers the app's bundled MCP servers with `pi.registerMcpServer()`, so pi's `mcp` extension
 * connects them next to the `mcp.json` servers. pi gives an `mcp.json` server of the same name
 * precedence. Registrations are not saved, so every load registers again with the current list.
 *
 * A server with a scope is registered when the session starts, by the address `sharedMcpServer`
 * gives; when it gives none, the server runs as a local command of this session. The extension also
 * passes `pi-gui:shared-mcp-server` offers from pi's event bus to `sharedMcpServer`.
 */
export function bundledMcpExtension(
  servers: BundledMcpServers,
  sharedMcpServer?: SharedMcpServer,
  onSharedMcpServersLost?: SharedMcpServersLost,
): InlineExtension {
  return {
    name: "pi-gui-bundled-mcp",
    hidden: true,
    factory: (pi) => {
      const scoped: BundledMcpServer[] = [];
      for (const server of servers()) {
        if (server.scope && "command" in server.config) {
          scoped.push(server);
          continue;
        }
        try {
          pi.registerMcpServer(server.name, server.config);
        } catch (error) {
          console.warn(`[pi-gui] bundled MCP server "${server.name}" not registered:`, error);
        }
      }

      pi.events.on(SHARED_MCP_SERVER_EVENT, (event) => {
        const offer = event as Partial<SharedMcpServerOffer> | undefined;
        if (!offer?.name || typeof offer.accept !== "function") return;
        const { accept, ...request } = offer as SharedMcpServerOffer;
        try {
          const address = sharedMcpServer?.({ name: request.name, offer: request });
          if (address) accept(address);
        } catch (error) {
          console.warn(`[pi-gui] shared MCP server offer "${request.name}" failed:`, error);
        }
      });

      /** The server as the app's list has it now; undefined when it has been switched off since. */
      const current = (name: string) =>
        servers().find((entry) => entry.name === name && entry.scope && "command" in entry.config);

      const register = async (name: string, session: { sessionId: string; cwd: string }) => {
        if (!current(name)) return;
        const address = await Promise.resolve(sharedMcpServer?.({ name, session })).catch(
          (error: unknown) => {
            console.warn(`[pi-gui] no shared address for MCP server "${name}":`, error);
            return undefined;
          },
        );
        // A switch-off during the wait makes the app decline: that must not start it as a local command.
        const server = current(name);
        if (!server) return;
        try {
          pi.registerMcpServer(
            name,
            address ? sharedConfig(server.config, address) : server.config,
          );
        } catch (error) {
          console.warn(`[pi-gui] bundled MCP server "${name}" not registered:`, error);
        }
      };

      let stopListening: (() => void) | undefined;
      pi.on("session_shutdown", () => {
        stopListening?.();
        stopListening = undefined;
      });
      pi.on("session_start", async (_event, ctx) => {
        const session = {
          sessionId: ctx.sessionManager.getSessionId(),
          cwd: ctx.sessionManager.getCwd?.() ?? ctx.cwd,
        };
        stopListening?.();
        stopListening = onSharedMcpServersLost?.(() => {
          // Stop using the old addresses now: whatever listens there next must get no request.
          for (const server of scoped) {
            try {
              pi.unregisterMcpServer(server.name);
            } catch (error) {
              console.warn(`[pi-gui] bundled MCP server "${server.name}" not unregistered:`, error);
            }
          }
          pi.events.emit(SHARED_MCP_SERVERS_LOST_EVENT, {});
          Promise.all(scoped.map((server) => register(server.name, session))).catch(
            () => undefined,
          );
        });
        await Promise.all(scoped.map((server) => register(server.name, session)));
      });
    },
  };
}

/** The server's config with its command replaced by the address that reaches it. */
export function sharedConfig(
  config: McpServerConfig,
  address: SharedMcpServerAddress,
): McpServerConfig {
  const {
    command: _command,
    args: _args,
    env: _env,
    cwd: _cwd,
    ...kept
  } = config as McpServerConfig & Record<string, unknown>;
  return { ...kept, url: address.url, headers: { ...address.headers } } as McpServerConfig;
}
