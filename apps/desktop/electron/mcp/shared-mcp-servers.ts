import { randomBytes } from "node:crypto";
import type { McpServerConfig } from "@earendil-works/pi-coding-agent";
import type {
  SharedMcpScope,
  SharedMcpServerAddress,
  SharedMcpServerRequest,
} from "@pi-gui/pi-sdk-driver";
import type { BundledMcpServer } from "./bundled-mcp-servers";
import type { HubInbound, HubOutbound } from "./hub/hub-protocol";
import type { McpCopyInfo, McpServerDefinition } from "./hub/mcp-hub";

/** The hub's utility process, as main talks to it. */
export interface HubProcess {
  readonly pid: number | undefined;
  postMessage(message: HubInbound): void;
  onMessage(listener: (message: HubOutbound) => void): void;
  onExit(listener: () => void): void;
  kill(): void;
}

export interface SharedMcpServersOptions {
  readonly appExecPath: string;
  readonly savedAnswersPath: string;
  readonly homeDir: string;
  /** The bundled servers, switched on or off; only local ones with a scope go through the hub. */
  readonly servers: () => readonly BundledMcpServer[];
  /** The folder of the project a session's folder belongs to: a pi-gui worktree counts as its project. */
  readonly projectDirForCwd: (cwd: string) => Promise<string>;
  readonly launchHub: () => HubProcess;
  /** How long main waits before it starts a hub again after it exited. */
  readonly restartDelayMs?: number;
  readonly wait?: (ms: number) => Promise<void>;
}

const RESTART_DELAY_MS = 1_000;

/** The key one copy of a server serves: every session with the same key shares the copy. */
export function scopeKey(
  scope: SharedMcpScope,
  context: { readonly sessionId: string; readonly projectDir: string },
): string {
  switch (scope) {
    case "app":
      return "app";
    case "project":
      return `project:${context.projectDir}`;
    case "thread":
      return `thread:${context.sessionId}`;
  }
}

/** Main's side of the MCP hub: starts and restarts it, and gives sessions the address of a server. */
export class SharedMcpServers {
  private readonly token = randomBytes(32).toString("base64url");
  private readonly definitions = new Map<string, McpServerDefinition>();
  private readonly routes = new Map<string, string>();
  private readonly acks = new Map<number, () => void>();
  private hub: HubProcess | undefined;
  private port = 0;
  private ready: Promise<number> = Promise.resolve(0);
  private markReady: (port: number) => void = () => undefined;
  private mirror: readonly McpCopyInfo[] = [];
  private nextAck = 1;
  private disposed = false;
  private listening = false;

  constructor(private readonly options: SharedMcpServersOptions) {}

  /** Starts the hub; resolves once it listens. */
  start(): Promise<void> {
    this.launch();
    return this.ready.then(() => undefined);
  }

  /**
   * The address of a server for a session, or of an offered server; undefined when this app does
   * not run it through the hub. The decision is synchronous, the address arrives once the hub listens.
   */
  sharedMcpServer(request: SharedMcpServerRequest): Promise<SharedMcpServerAddress> | undefined {
    if ("session" in request) {
      const server = this.localServer(request.name);
      if (!server?.scope || !("command" in server.config)) return undefined;
      const { scope, config } = server;
      const { sessionId, cwd } = request.session;
      return this.options.projectDirForCwd(cwd).then((projectDir) => {
        const key = scopeKey(scope, { sessionId, projectDir });
        const folder =
          scope === "app" ? this.options.homeDir : scope === "project" ? projectDir : cwd;
        return this.addressOf(this.define(server.name, key, config, folder));
      });
    }
    const { offer } = request;
    const config = offer.config;
    if (
      offer.name !== "backlog" ||
      offer.scope !== "project" ||
      typeof offer.project !== "string" ||
      !offer.project ||
      !("command" in config) ||
      config.args?.length !== 2 ||
      config.args[0] !== "mcp" ||
      config.args[1] !== "start"
    ) {
      return undefined;
    }
    return this.addressOf(
      this.define(offer.name, `project:${offer.project}`, config, offer.project),
    );
  }

  /** Where Settings reads a local server's saved answers from; undefined for a server the hub does not run. */
  async statusConfig(name: string): Promise<McpServerConfig | undefined> {
    const server = this.localServer(name);
    if (!server?.scope || !("command" in server.config)) return undefined;
    this.define(name, "status", server.config, this.options.homeDir, `status-${name}`);
    const port = await this.ready;
    return {
      url: `http://127.0.0.1:${port}/status/${encodeURIComponent(name)}`,
      headers: this.headers(),
    };
  }

  /** Stops every copy of the server, for a server that is switched off. */
  stop(name: string): Promise<void> {
    return this.request({ type: "stop", name });
  }

  expireIdle(): Promise<void> {
    return this.request({ type: "expireIdle" });
  }

  copies(): readonly McpCopyInfo[] {
    return this.mirror;
  }

  hubInfo(): { readonly pid: number | undefined; readonly port: number } {
    return { pid: this.listening ? this.hub?.pid : undefined, port: this.port };
  }

  dispose(): void {
    this.disposed = true;
    this.hub?.kill();
  }

  private localServer(name: string): BundledMcpServer | undefined {
    return this.options.servers().find((server) => server.name === name);
  }

  private headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.token}` };
  }

  private define(
    name: string,
    key: string,
    config: McpServerConfig,
    cwd: string,
    fixedRoute?: string,
  ): string {
    if (!("command" in config)) throw new Error(`MCP server "${name}" is not a local server`);
    const routeKey = `${name}\0${key}`;
    let route = fixedRoute ?? this.routes.get(routeKey);
    if (!route) {
      route = randomBytes(16).toString("hex");
      this.routes.set(routeKey, route);
    }
    const definition: McpServerDefinition = {
      route,
      name,
      scopeKey: key,
      command: config.command,
      args: config.args ?? [],
      env: config.env ?? {},
      cwd,
    };
    this.definitions.set(route, definition);
    this.hub?.postMessage({ type: "define", definition });
    return route;
  }

  private async addressOf(route: string): Promise<SharedMcpServerAddress> {
    const port = await this.ready;
    return { url: `http://127.0.0.1:${port}/mcp/${route}`, headers: this.headers() };
  }

  private request(message: { type: "stop"; name: string } | { type: "expireIdle" }): Promise<void> {
    const hub = this.hub;
    if (!hub) return Promise.resolve();
    const id = this.nextAck++;
    return new Promise((resolve) => {
      this.acks.set(id, resolve);
      hub.postMessage({ ...message, id });
    });
  }

  private launch(): void {
    this.listening = false;
    this.ready = new Promise((resolve) => (this.markReady = resolve));
    const hub = this.options.launchHub();
    this.hub = hub;
    hub.onMessage((message) => {
      if (message.type === "ready") {
        if (this.port !== 0 && message.port !== this.port) {
          console.warn(
            `[pi-gui] mcp hub moved from port ${this.port} to ${message.port}; open threads reach it after they reload`,
          );
        }
        this.port = message.port;
        this.listening = true;
        for (const definition of this.definitions.values()) {
          hub.postMessage({ type: "define", definition });
        }
        this.markReady(message.port);
      } else if (message.type === "copies") {
        this.mirror = message.copies;
      } else {
        this.acks.get(message.id)?.();
        this.acks.delete(message.id);
      }
    });
    hub.onExit(() => {
      if (this.hub === hub) this.hub = undefined;
      this.listening = false;
      this.mirror = [];
      for (const resolve of this.acks.values()) resolve();
      this.acks.clear();
      if (this.disposed) return;
      console.warn("[pi-gui] mcp hub exited; starting it again");
      const wait =
        this.options.wait ??
        ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
      wait(this.options.restartDelayMs ?? RESTART_DELAY_MS)
        .then(() => {
          if (!this.disposed) this.launch();
        })
        .catch((error: unknown) => console.error("[pi-gui] mcp hub did not restart:", error));
    });
    hub.postMessage({
      type: "start",
      token: this.token,
      port: this.port,
      appExecPath: this.options.appExecPath,
      savedAnswersPath: this.options.savedAnswersPath,
    });
  }
}
