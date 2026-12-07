import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { statSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { dirname } from "node:path";
import type { McpClient, StdioTransport } from "@earendil-works/pi-mcp";

// pi-mcp is ES module only, so it is loaded with a real `import()`; a `require` of it fails.
type PiMcp = typeof import("@earendil-works/pi-mcp");
let piMcp: Promise<PiMcp> | undefined;
const loadPiMcp = (): Promise<PiMcp> => (piMcp ??= import("@earendil-works/pi-mcp"));

/** A copy stops when no request has been in flight for this long. */
export const MCP_SERVER_IDLE_MS = 600_000;

const LIST_CHANGED_EVENT = `data: ${JSON.stringify({
  jsonrpc: "2.0",
  method: "notifications/tools/list_changed",
})}\n\n`;
const SWEEP_INTERVAL_MS = 30_000;
const MAX_REQUEST_TIMEOUT_MS = 2_147_483_647;
const MAX_BODY_BYTES = 64 * 1024 * 1024;
/** The scope key of a copy that only reads a server's answers. */
export const ANSWERS_SCOPE_KEY = "answers";

/** A route the hub may serve, sent by main. */
export interface McpServerDefinition {
  readonly route: string;
  readonly name: string;
  readonly scopeKey: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly cwd?: string;
}

export interface McpCopyInfo {
  readonly name: string;
  readonly scopeKey: string;
  readonly pid: number;
}

export interface McpHubOptions {
  readonly token: string;
  /** 0 or undefined picks a free port. */
  readonly port?: number;
  /** The app's main executable; a server defined with it runs with this process's executable. */
  readonly appExecPath: string;
  readonly savedAnswersPath: string;
  readonly now?: () => number;
  /** How often idle copies are looked for; 0 turns the timer off (tests call `sweepIdle`). */
  readonly sweepIntervalMs?: number;
  readonly onCopies?: (copies: readonly McpCopyInfo[]) => void;
}

export interface McpHub {
  readonly port: number;
  /** The address the hub listens on. */
  readonly host: string;
  define(definition: McpServerDefinition): void;
  /** Stops every copy of the server. */
  stop(name: string): Promise<void>;
  /** Stops every copy that has no request in flight. */
  expireIdle(): Promise<void>;
  /** Stops every copy that has had no request in flight for the idle time. */
  sweepIdle(): Promise<void>;
  copies(): McpCopyInfo[];
  close(): Promise<void>;
}

interface SavedAnswers {
  fingerprint: string;
  capabilities: Record<string, unknown>;
  serverInfo: unknown;
  instructions?: string;
  tools: unknown[];
}

interface Copy {
  readonly definition: McpServerDefinition;
  readonly scopeKey: string;
  readonly client: McpClient;
  readonly pid: number;
  inflight: number;
  lastUsed: number;
  /** Set once the connection is closing or closed: calls on it fail and the route needs a new copy. */
  exited: boolean;
  /** Settles once the server's process has exited; the route stays taken until then. */
  readonly gone: Promise<void>;
}

interface Session {
  readonly name: string;
  readonly route: string;
  stream?: ServerResponse;
  /** A list change that happened while no stream was open, sent when one opens. */
  listChangedPending?: boolean;
}

type JsonRpcRequest = { id?: string | number; method?: string; params?: Record<string, unknown> };

export async function createMcpHub(options: McpHubOptions): Promise<McpHub> {
  const {
    McpClient: Client,
    McpConnectionClosedError,
    McpError,
    StdioTransport: Stdio,
  } = await loadPiMcp();
  const now = options.now ?? Date.now;
  const definitions = new Map<string, McpServerDefinition>();
  const copies = new Map<string, Copy>();
  const starting = new Map<string, Promise<Copy>>();
  /** The server name of each route that has had a copy start. */
  const routeNames = new Map<string, string>();
  const readers = new Map<string, Promise<SavedAnswers>>();
  const readerCopies = new Set<McpCopyInfo>();
  /** Servers whose process is starting, by name, so a switch-off can end them before they connect. */
  const connecting = new Map<string, Set<StdioTransport>>();
  /** Processes that only read a server's answers, by name, from their start until they are closed. */
  const readerProcesses = new Map<string, Set<StdioTransport>>();
  /** Servers switched off: nothing starts for them until a route of the name is defined again. */
  const stopped = new Set<string>();
  const sessions = new Map<string, Session>();
  const sockets = new Set<Socket>();
  const saved = await loadSavedAnswers(options.savedAnswersPath);
  let saving = Promise.resolve();
  let closed = false;
  const token = Buffer.from(`Bearer ${options.token}`);

  function snapshot(): McpCopyInfo[] {
    return [
      ...[...copies.values()].map((copy) => ({
        name: copy.definition.name,
        scopeKey: copy.scopeKey,
        pid: copy.pid,
      })),
      ...readerCopies,
    ];
  }

  function publishCopies(): void {
    options.onCopies?.(snapshot());
  }

  function persistAnswers(): Promise<void> {
    const contents = JSON.stringify(Object.fromEntries(saved), null, 2);
    saving = saving.then(async () => {
      await mkdir(dirname(options.savedAnswersPath), { recursive: true });
      const temp = `${options.savedAnswersPath}.${process.pid}.tmp`;
      await writeFile(temp, contents);
      await rename(temp, options.savedAnswersPath);
    });
    saving = saving.catch((error) =>
      console.warn("[pi-gui] mcp hub could not save answers:", error),
    );
    return saving;
  }

  function transportFor(definition: McpServerDefinition): StdioTransport {
    return new Stdio({
      command: definition.command === options.appExecPath ? process.execPath : definition.command,
      args: [...definition.args],
      env: { ...definition.env },
      ...(definition.cwd ? { cwd: definition.cwd } : {}),
    });
  }

  function failure(definition: McpServerDefinition, error: unknown, stderr = ""): Error {
    const detail = error instanceof Error ? error.message : String(error);
    const tail = stderr.trim().slice(-500);
    return new Error(
      `MCP server "${definition.name}" failed to start: ${detail}${tail ? ` (${tail})` : ""}`,
    );
  }

  const switchedOff = (definition: McpServerDefinition): Error =>
    new Error(`MCP server "${definition.name}" is switched off`);

  async function connect(definition: McpServerDefinition) {
    if (stopped.has(definition.name)) throw switchedOff(definition);
    const transport = transportFor(definition);
    const pendingTransports = connecting.get(definition.name) ?? new Set<StdioTransport>();
    pendingTransports.add(transport);
    connecting.set(definition.name, pendingTransports);
    const client = new Client({
      name: "pi-gui-mcp-hub",
      version: "1",
      requestTimeoutMs: MAX_REQUEST_TIMEOUT_MS,
      connectTimeoutMs: 120_000,
    });
    try {
      await client.connect(transport);
      if (stopped.has(definition.name)) throw switchedOff(definition);
    } catch (error) {
      await client.close().catch(() => undefined);
      await transport.close().catch(() => undefined);
      throw stopped.has(definition.name)
        ? switchedOff(definition)
        : failure(definition, error, transport.stderr);
    } finally {
      pendingTransports.delete(transport);
    }
    return { client, transport, pid: transport.pid ?? 0 };
  }

  function answersOf(
    definition: McpServerDefinition,
    client: McpClient,
    tools: unknown[],
  ): SavedAnswers {
    return {
      fingerprint: fingerprint(definition),
      capabilities: { ...(client.serverCapabilities as Record<string, unknown> | undefined) },
      serverInfo: client.serverInfo,
      ...(client.instructions ? { instructions: client.instructions } : {}),
      tools,
    };
  }

  function getAnswers(definition: McpServerDefinition): Promise<SavedAnswers> {
    const current = saved.get(definition.name);
    if (current && current.fingerprint === fingerprint(definition)) return Promise.resolve(current);
    let reading = readers.get(definition.name);
    if (!reading) {
      reading = readAnswers(definition).finally(() => readers.delete(definition.name));
      readers.set(definition.name, reading);
    }
    return reading;
  }

  async function readAnswers(definition: McpServerDefinition): Promise<SavedAnswers> {
    const { client, transport, pid } = await connect(definition);
    const live = readerProcesses.get(definition.name) ?? new Set<StdioTransport>();
    live.add(transport);
    readerProcesses.set(definition.name, live);
    const info: McpCopyInfo = { name: definition.name, scopeKey: ANSWERS_SCOPE_KEY, pid };
    readerCopies.add(info);
    publishCopies();
    try {
      const answers = answersOf(definition, client, await client.listTools());
      if (stopped.has(definition.name)) throw switchedOff(definition);
      saved.set(definition.name, answers);
      await persistAnswers();
      return answers;
    } catch (error) {
      throw stopped.has(definition.name) ? switchedOff(definition) : failure(definition, error);
    } finally {
      await client.close().catch(() => undefined);
      await transport.close().catch(() => undefined);
      live.delete(transport);
      readerCopies.delete(info);
      publishCopies();
    }
  }

  async function syncTools(copy: Copy): Promise<void> {
    let tools: unknown[];
    try {
      tools = await copy.client.listTools();
    } catch {
      return;
    }
    const name = copy.definition.name;
    const current = saved.get(name);
    if (current && JSON.stringify(current.tools) === JSON.stringify(tools)) return;
    saved.set(name, answersOf(copy.definition, copy.client, tools));
    await persistAnswers();
    if (!current) return;
    for (const session of sessions.values()) {
      if (session.name !== name) continue;
      if (session.stream) session.stream.write(LIST_CHANGED_EVENT);
      else session.listChangedPending = true;
    }
  }

  async function startCopy(definition: McpServerDefinition): Promise<Copy> {
    const { client, transport, pid } = await connect(definition);
    let markGone: () => void = () => undefined;
    const gone = new Promise<void>((resolve) => (markGone = resolve));
    const copy: Copy = {
      definition,
      scopeKey: definition.scopeKey,
      client,
      pid,
      // The start itself counts as a request in flight, so the copy is not swept before its caller uses it.
      inflight: 1,
      lastUsed: now(),
      exited: false,
      gone,
    };
    // The client reports a close before the server's process has exited, so the route is freed
    // only by the process's own exit: a call during a stop must not start a second copy.
    client.onClose(() => {
      copy.exited = true;
    });
    transport.onClose(() => {
      copy.exited = true;
      if (copies.get(definition.route) === copy) {
        copies.delete(definition.route);
        publishCopies();
      }
      markGone();
    });
    client.onNotification("notifications/tools/list_changed", () => {
      syncTools(copy).catch(() => undefined);
    });
    copies.set(definition.route, copy);
    publishCopies();
    await syncTools(copy);
    copy.inflight -= 1;
    copy.lastUsed = now();
    return copy;
  }

  async function copyFor(definition: McpServerDefinition): Promise<Copy> {
    if (stopped.has(definition.name)) throw switchedOff(definition);
    for (
      let running = copies.get(definition.route);
      running;
      running = copies.get(definition.route)
    ) {
      if (!running.exited) return running;
      await running.gone;
    }
    let pending = starting.get(definition.route);
    if (!pending) {
      pending = startCopy(definition).finally(() => starting.delete(definition.route));
      routeNames.set(definition.route, definition.name);
      starting.set(definition.route, pending);
    }
    return pending;
  }

  async function stopCopy(copy: Copy): Promise<void> {
    await copy.client.close().catch(() => undefined);
    await copy.gone;
  }

  async function stopWhere(predicate: (copy: Copy) => boolean): Promise<void> {
    await Promise.all([...copies.values()].filter(predicate).map(stopCopy));
  }

  const respond = (
    res: ServerResponse,
    id: string | number | undefined,
    payload: { result: unknown } | { error: { code: number; message: string; data?: unknown } },
    sessionId?: string,
  ): void => {
    if (res.writableEnded || res.destroyed) return;
    res.writeHead(200, {
      "content-type": "application/json",
      ...(sessionId ? { "mcp-session-id": sessionId } : {}),
    });
    res.end(JSON.stringify({ jsonrpc: "2.0", id, ...payload }));
  };

  async function handlePost(
    res: ServerResponse,
    message: JsonRpcRequest,
    session: string | undefined,
    definition: McpServerDefinition,
    status: boolean,
  ): Promise<void> {
    const { method, id } = message;
    if (method === "initialize") {
      try {
        const answers = await getAnswers(definition);
        const sessionId = randomUUID();
        sessions.set(sessionId, { name: definition.name, route: routeKey(definition, status) });
        const {
          logging: _logging,
          completions: _completions,
          ...capabilities
        } = answers.capabilities;
        respond(
          res,
          id,
          {
            result: {
              protocolVersion: message.params?.protocolVersion,
              capabilities: {
                ...capabilities,
                tools: { ...(capabilities.tools as object | undefined), listChanged: true },
              },
              serverInfo: answers.serverInfo,
              ...(answers.instructions ? { instructions: answers.instructions } : {}),
            },
          },
          sessionId,
        );
      } catch (error) {
        respond(res, id, { error: { code: -32000, message: errorText(error) } });
      }
      return;
    }
    if (method === "ping" || method === "logging/setLevel") {
      respond(res, id, { result: {} }, session);
      return;
    }
    if (method === "tools/list") {
      try {
        respond(res, id, { result: { tools: (await getAnswers(definition)).tools } }, session);
      } catch (error) {
        respond(res, id, { error: { code: -32000, message: errorText(error) } }, session);
      }
      return;
    }
    if (status) {
      respond(
        res,
        id,
        {
          error: { code: -32601, message: "A status route answers initialize and tools/list only" },
        },
        session,
      );
      return;
    }
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) abort.abort();
    });
    let copy: Copy | undefined;
    try {
      copy = await copyFor(definition);
      copy.inflight += 1;
      const result = await copy.client.request(method ?? "", message.params, {
        signal: abort.signal,
        timeoutMs: MAX_REQUEST_TIMEOUT_MS,
      });
      respond(res, id, { result }, session);
    } catch (error) {
      if (abort.signal.aborted) return;
      if (error instanceof McpError) {
        respond(
          res,
          id,
          { error: { code: error.code, message: error.message, data: error.data } },
          session,
        );
      } else if (copy && (copy.exited || error instanceof McpConnectionClosedError)) {
        respond(
          res,
          id,
          {
            error: {
              code: -32000,
              message: `MCP server "${definition.name}" exited before it answered`,
            },
          },
          session,
        );
      } else {
        respond(res, id, { error: { code: -32000, message: errorText(error) } }, session);
      }
    } finally {
      if (copy) {
        copy.inflight -= 1;
        copy.lastUsed = now();
      }
    }
  }

  function routeKey(definition: McpServerDefinition, status: boolean): string {
    return status ? `status:${definition.name}` : definition.route;
  }

  function resolveRoute(
    pathname: string,
  ): { definition: McpServerDefinition; status: boolean } | undefined {
    const [, kind, key, ...rest] = pathname.split("/");
    if (rest.length > 0 || !key) return undefined;
    if (kind === "mcp") {
      const definition = definitions.get(key);
      return definition ? { definition, status: false } : undefined;
    }
    if (kind === "status") {
      const definition = [...definitions.values()].find((candidate) => candidate.name === key);
      return definition ? { definition, status: true } : undefined;
    }
    return undefined;
  }

  const server: Server = createServer((req, res) => {
    void handle(req, res).catch((error) => {
      console.warn("[pi-gui] mcp hub request failed:", error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const given = Buffer.from(req.headers.authorization ?? "");
    if (given.length !== token.length || !timingSafeEqual(given, token)) {
      res.writeHead(401).end();
      return;
    }
    const target = resolveRoute(new URL(req.url ?? "/", "http://127.0.0.1").pathname);
    if (!target) {
      res.writeHead(404).end();
      return;
    }
    const { definition, status } = target;
    const sessionId = header(req, "mcp-session-id");
    const known = sessionId ? sessions.get(sessionId) : undefined;
    const valid = known && known.route === routeKey(definition, status);

    if (req.method === "GET") {
      if (!sessionId || !valid || !known) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      res.flushHeaders();
      known.stream = res;
      if (known.listChangedPending) {
        known.listChangedPending = false;
        res.write(LIST_CHANGED_EVENT);
      }
      res.on("close", () => {
        if (known.stream === res) known.stream = undefined;
      });
      return;
    }
    if (req.method === "DELETE") {
      if (sessionId && valid) sessions.delete(sessionId);
      res.writeHead(valid ? 200 : 404).end();
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    const message = await readJson(req);
    if (!message) {
      res.writeHead(400).end();
      return;
    }
    if (message.method !== "initialize" && !valid) {
      res.writeHead(404).end();
      return;
    }
    if (message.id === undefined || !message.method) {
      res.writeHead(202).end();
      return;
    }
    await handlePost(res, message, sessionId, definition, status);
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const host = typeof address === "object" && address ? address.address : "";

  const intervalMs = options.sweepIntervalMs ?? SWEEP_INTERVAL_MS;
  const timer =
    intervalMs > 0
      ? setInterval(() => {
          hub.sweepIdle().catch(() => undefined);
        }, intervalMs)
      : undefined;
  timer?.unref();

  const hub: McpHub = {
    port,
    host,
    define: (definition) => {
      stopped.delete(definition.name);
      definitions.set(definition.route, definition);
    },
    stop: async (name) => {
      stopped.add(name);
      for (const [route, definition] of definitions) {
        if (definition.name === name) definitions.delete(route);
      }
      await Promise.all([
        ...[...(connecting.get(name) ?? []), ...(readerProcesses.get(name) ?? [])].map(
          (transport) => transport.close().catch(() => undefined),
        ),
        stopWhere((copy) => copy.definition.name === name),
      ]);
      // Their processes are gone, so the readers and starts that held them end at once.
      await Promise.allSettled([
        readers.get(name),
        ...[...starting].filter(([route]) => routeNames.get(route) === name).map(([, p]) => p),
      ]);
    },
    expireIdle: () => stopWhere((copy) => copy.inflight === 0),
    sweepIdle: () =>
      stopWhere((copy) => copy.inflight === 0 && now() - copy.lastUsed >= MCP_SERVER_IDLE_MS),
    copies: snapshot,
    close: async () => {
      if (closed) return;
      closed = true;
      if (timer) clearInterval(timer);
      for (const session of sessions.values()) session.stream?.end();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await stopWhere(() => true);
      await saving;
    },
  };
  return hub;
}

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function readJson(req: IncomingMessage): Promise<JsonRpcRequest | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) return undefined;
    chunks.push(chunk as Buffer);
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as JsonRpcRequest)
      : undefined;
  } catch {
    return undefined;
  }
}

async function loadSavedAnswers(path: string): Promise<Map<string, SavedAnswers>> {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8")) as Record<string, SavedAnswers>;
    return new Map(Object.entries(parsed));
  } catch {
    return new Map();
  }
}

/** Changes when the command, its arguments, or the files the command and first argument name change. */
function fingerprint(definition: McpServerDefinition): string {
  const modified = (file: string | undefined): number | null => {
    if (!file) return null;
    try {
      return statSync(file).mtimeMs;
    } catch {
      return null;
    }
  };
  return createHash("sha256")
    .update(
      JSON.stringify([
        definition.command,
        definition.args,
        modified(definition.command),
        modified(definition.args[0]),
      ]),
    )
    .digest("hex");
}
