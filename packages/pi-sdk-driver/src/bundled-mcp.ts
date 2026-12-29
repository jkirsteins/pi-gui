/**
 * State, sign-in and sign-out of the app's bundled MCP servers, run in this process with pi's own
 * MCP classes. `pi mcp` reads only `mcp.json`, so it cannot see servers registered with
 * `pi.registerMcpServer()`. These classes are the ones a session uses, so connecting, refreshing a
 * token, locking and the credential format (`mcp-auth.json` in pi's agent directory, keyed by name
 * and URL) match what threads do.
 *
 * pi's package `exports` map does not list its MCP runtime, so the module is found beside the
 * package entry, as `resolveBundledPiCliPath` finds the CLI. A pi upgrade that moves it fails here.
 */
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { BundledMcpServer } from "./bundled-mcp-extension.js";

/** What `pi mcp list` reports for a server that is switched on. */
export interface BundledMcpServerState {
  readonly name: string;
  readonly state: "connected" | "needs-auth" | "failed";
  readonly toolCount: number;
  readonly error?: string;
  /** An HTTP server without an Authorization header, so Sign in and Sign out apply. */
  readonly usesOAuth: boolean;
}

export interface BundledMcpSignInOptions {
  /** The folder a stdio server starts in. */
  readonly cwd: string;
  /** Stops the sign-in at any step; it then rejects with `BundledMcpSignInCancelledError`. */
  readonly signal?: AbortSignal;
  /** Called with the authorization link before the browser is opened with it. */
  readonly onAuthorizationUrl?: (url: string) => void;
  /** False leaves the browser closed; the caller shows the link itself. Default true. */
  readonly openBrowser?: boolean;
}

/** The person cancelled the sign-in, or it was not finished in time. */
export class BundledMcpSignInCancelledError extends Error {
  constructor(name: string) {
    super(`Sign-in to MCP server "${name}" was cancelled or not completed in time.`);
    this.name = "BundledMcpSignInCancelledError";
  }
}

/** How long a sign-in waits for the browser, as `pi mcp login` does by default. */
const SIGN_IN_TIMEOUT_MS = 300_000;

interface McpTool {
  readonly name: string;
}

interface McpServerEntry {
  name: string;
  config: BundledMcpServer["config"];
  source: string;
  scope?: "global" | "project" | "extension";
}

interface Connection {
  state: string;
  error: string | undefined;
  tools: McpTool[];
  challenge: unknown;
  readonly oauthUrl: string | undefined;
  oauthSettings(): unknown;
  getClient(): Promise<unknown>;
  reconnect(): Promise<void>;
  close(): Promise<void>;
}

interface CredentialStore {
  forServer(name: string, serverUrl: string): unknown;
  remove(name: string, serverUrl: string): boolean;
}

/** The parts of pi's `dist/extensions/mcp/runtime.js` and `dist/utils/open-browser.js` used here. */
interface PiMcpRuntime {
  McpServerConnection: new (options: {
    entry: McpServerEntry;
    cwd: string;
    createTransport: unknown;
    credentials: CredentialStore;
    onTools: () => void;
  }) => Connection;
  createDefaultTransport: unknown;
  McpOAuthCredentialStore: new () => CredentialStore;
  McpSignInCancelledError: new (...args: never[]) => Error;
  signInMcpServer(options: {
    serverUrl: string;
    store: unknown;
    settings: unknown;
    challenge?: unknown;
    prompt: {
      showAuthorizationUrl(url: URL): void;
      promptForRedirectUrl(signal: AbortSignal): Promise<string | undefined>;
    };
    signal?: AbortSignal;
  }): Promise<void>;
  openBrowser(target: string): void;
}

let runtime: Promise<PiMcpRuntime> | undefined;

function piDistPath(...parts: string[]): string {
  const entry = fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent"));
  return join(dirname(entry), ...parts);
}

function loadRuntime(): Promise<PiMcpRuntime> {
  runtime ??= Promise.all([
    import(pathToFileURL(piDistPath("extensions", "mcp", "runtime.js")).href),
    import(pathToFileURL(piDistPath("utils", "open-browser.js")).href),
  ]).then(([mcp, browser]) => ({ ...(mcp as PiMcpRuntime), ...(browser as PiMcpRuntime) }));
  return runtime;
}

function connect(
  pi: PiMcpRuntime,
  server: BundledMcpServer,
  cwd: string,
  credentials: CredentialStore,
) {
  return new pi.McpServerConnection({
    entry: { name: server.name, config: server.config, source: "pi-gui", scope: "extension" },
    cwd,
    createTransport: pi.createDefaultTransport,
    credentials,
    onTools: () => undefined,
  });
}

/** Connects to each server once, as `pi mcp list` does, and reports what it found. */
export async function readBundledMcpStatus(
  servers: readonly BundledMcpServer[],
  options: { readonly cwd: string },
): Promise<BundledMcpServerState[]> {
  if (servers.length === 0) return [];
  const pi = await loadRuntime();
  const credentials = new pi.McpOAuthCredentialStore();
  return Promise.all(
    servers.map(async (server) => {
      const connection = connect(pi, server, options.cwd, credentials);
      try {
        await connection.getClient();
      } catch {
        // The connection records the state and error.
      }
      const state =
        connection.state === "connected" || connection.state === "needs-auth"
          ? connection.state
          : "failed";
      const result: BundledMcpServerState = {
        name: server.name,
        state,
        toolCount: state === "connected" ? connection.tools.length : 0,
        ...(state !== "connected" && connection.error ? { error: connection.error } : {}),
        usesOAuth: connection.oauthUrl !== undefined,
      };
      await connection.close();
      return result;
    }),
  );
}

/**
 * Signs in through the browser, as `pi mcp login` does: the authorization link is opened with the
 * platform launcher, and the loopback callback finishes the sign-in. Resolves once the server
 * connects with the new credentials; a server that is already signed in resolves at once.
 */
export async function signInBundledMcpServer(
  server: BundledMcpServer,
  options: BundledMcpSignInOptions,
): Promise<void> {
  const pi = await loadRuntime();
  const credentials = new pi.McpOAuthCredentialStore();
  const connection = connect(pi, server, options.cwd, credentials);
  try {
    const url = connection.oauthUrl;
    if (!url) {
      throw new Error(`MCP server "${server.name}" does not use OAuth.`);
    }
    try {
      await connection.getClient();
      return;
    } catch {
      if (connection.state !== "needs-auth") {
        throw new Error(
          `MCP server "${server.name}" failed to connect: ${connection.error ?? "unknown error"}`,
        );
      }
    }
    const signal = AbortSignal.any([
      AbortSignal.timeout(SIGN_IN_TIMEOUT_MS),
      ...(options.signal ? [options.signal] : []),
    ]);
    try {
      await pi.signInMcpServer({
        serverUrl: url,
        store: credentials.forServer(server.name, url),
        settings: connection.oauthSettings(),
        challenge: connection.challenge,
        prompt: {
          showAuthorizationUrl: (authorizationUrl) => {
            options.onAuthorizationUrl?.(authorizationUrl.href);
            if (options.openBrowser !== false) pi.openBrowser(authorizationUrl.href);
          },
          // Only the browser's callback can finish the sign-in; nobody pastes a redirect URL here.
          promptForRedirectUrl: async (waitSignal) => {
            if (!waitSignal.aborted) {
              await new Promise((resolve) =>
                waitSignal.addEventListener("abort", resolve, { once: true }),
              );
            }
            return undefined;
          },
        },
        signal,
      });
    } catch (error) {
      if (error instanceof pi.McpSignInCancelledError || signal.aborted) {
        throw new BundledMcpSignInCancelledError(server.name);
      }
      throw new Error(
        `Sign-in to MCP server "${server.name}" failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    connection.challenge = undefined;
    try {
      await connection.reconnect();
    } catch (error) {
      throw new Error(`Signed in, but ${error instanceof Error ? error.message : String(error)}`);
    }
  } finally {
    await connection.close();
  }
}

/** Deletes the server's stored credentials. Returns whether there were any. */
export async function signOutBundledMcpServer(
  server: BundledMcpServer,
  options: { readonly cwd: string },
): Promise<boolean> {
  const pi = await loadRuntime();
  const credentials = new pi.McpOAuthCredentialStore();
  const connection = connect(pi, server, options.cwd, credentials);
  try {
    const url = connection.oauthUrl;
    if (!url) {
      throw new Error(`MCP server "${server.name}" does not use OAuth.`);
    }
    return credentials.remove(server.name, url);
  } finally {
    await connection.close();
  }
}
