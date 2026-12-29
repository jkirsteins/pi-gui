import { redactUrlsInText } from "@pi-gui/pi-sdk-driver/mcp-redact";
import { mcpNamespace } from "./bundled-mcp-servers";
import {
  deliverRedirect,
  noBrowserPath,
  phoneSignInLink,
  redirectToDeliver,
  withoutValues,
} from "./phone-sign-in";
import type {
  McpConnectionState,
  McpRefreshMode,
  McpServerScope,
  McpServerStatus,
  McpSignInProgress,
  McpWorkspaceStatus,
} from "../../contracts/ipc";

/** What the owner needs from the app: running pi's `mcp` CLI for a folder and telling windows. */
export interface McpStatusHost {
  /** Runs `pi mcp <args>` in the folder; rejects for an unknown folder. */
  readonly runMcp: (
    workspaceId: string,
    args: readonly string[],
    options: {
      readonly signal?: AbortSignal;
      readonly onStdout?: (chunk: string) => void;
      readonly env?: Readonly<Record<string, string>>;
    },
  ) => Promise<{
    readonly stdout: string;
    readonly stderr: string;
    readonly exitCode: number | null;
  }>;
  /** Whether the folder's `mcp.json` files hold a server that is switched on. */
  readonly hasEnabledServers: (workspaceId: string) => boolean | Promise<boolean>;
  /** The folder's servers that sign in with OAuth, from its `mcp.json` files. */
  readonly oauthServers: (
    workspaceId: string,
  ) =>
    | readonly { readonly name: string; readonly scope: McpServerScope }[]
    | Promise<readonly { readonly name: string; readonly scope: McpServerScope }[]>;
  readonly publish: (status: McpWorkspaceStatus) => void;
  /** A sign-in ended and the folder's state was read again; `connected` says it worked. */
  readonly signInFinished?: (result: McpSignInResult) => void;
  readonly now: () => number;
  /** The MCP servers pi-gui ships, read and signed in to in-process; none when omitted. */
  readonly bundled?: BundledMcpHost;
}

/** A bundled server's state as pi's MCP classes report it. */
export interface BundledMcpRead {
  readonly name: string;
  readonly state: "connected" | "needs-auth" | "failed";
  readonly toolCount: number;
  readonly error?: string;
  readonly usesOAuth: boolean;
}

/** What the owner needs to show and sign in to the servers pi-gui ships. */
export interface BundledMcpHost {
  /** Every bundled server, with whether its switch is on. */
  readonly servers: () => readonly { readonly name: string; readonly enabled: boolean }[];
  /** Every server name the folder's `mcp.json` files define; such a name replaces a bundled one. */
  readonly configuredNames: (workspaceId: string) => readonly string[] | Promise<readonly string[]>;
  /** Connects to the named bundled servers once, from the folder. */
  readonly read: (
    workspaceId: string,
    names: readonly string[],
  ) => Promise<readonly BundledMcpRead[]>;
  /** Signs in through the browser; rejects when the sign-in fails or is cancelled. */
  readonly signIn: (
    workspaceId: string,
    name: string,
    options: {
      readonly signal: AbortSignal;
      readonly onUrl: (url: string) => void;
      readonly openBrowser: boolean;
    },
  ) => Promise<void>;
  readonly signOut: (workspaceId: string, name: string) => Promise<void>;
}

export interface McpSignInResult {
  readonly workspaceId: string;
  readonly scope: McpServerScope;
  readonly name: string;
  readonly connected: boolean;
}

export interface McpStatusOptions {
  /** A read asked for only if stale is skipped when one finished this recently. */
  readonly staleAfterMs: number;
}

interface RunningSignIn {
  readonly workspaceId: string;
  readonly scope: McpServerScope;
  readonly name: string;
  readonly origin: "config" | "bundled";
  readonly controller: AbortController;
  phase: "starting" | "waiting";
  url?: string;
  cancelled: boolean;
  /** The phone catches the redirect, and the Mac opens no browser. */
  readonly onPhone: boolean;
  /** Settles once pi's own sign-in has ended. */
  ended?: Promise<void>;
  /** The authorization codes the phone gave this sign-in; no error of it shows them. */
  readonly submitted: string[];
}

interface WorkspaceEntry {
  servers?: readonly McpServerStatus[];
  readError?: string;
  readAt?: number;
  /** Something changed in the app since the last read, so the servers shown may be out of date. */
  stale?: boolean;
  reading?: Promise<void>;
  /** Why the last sign-in or sign-out of a server failed, by server name. */
  actionErrors: Map<string, string>;
}

const PHONE_UNSUPPORTED = "This server's sign-in works only on the Mac.";
const NOT_RUNNING = "This sign-in is no longer running. Try again.";
const UNEXPECTED_REDIRECT = "The sign-in page returned an unexpected address. Try again.";
const NOT_FINISHED = "The Mac could not finish the sign-in. Try again.";
const DELIVER_TIMEOUT_MS = 10_000;

const CONNECTION_STATES: readonly string[] = ["connected", "needs-auth", "failed", "disabled"];

/**
 * Each folder's MCP server state as pi reports it (`pi mcp list --json`), and the sign-ins and
 * sign-outs the app runs through pi's own `mcp login` and `mcp logout`. Reads of one folder run
 * one at a time; every change publishes the folder's new status.
 */
export class McpStatusOwner {
  private readonly entries = new Map<string, WorkspaceEntry>();
  private readonly signIns = new Map<string, RunningSignIn>();
  private disposed = false;
  /** Ends the reads and sign-outs still running when the app quits. */
  private readonly lifetime = new AbortController();

  constructor(
    private readonly host: McpStatusHost,
    private readonly options: McpStatusOptions,
  ) {}

  /** The last state read for the folder; starts a first read when there is none. */
  get(workspaceId: string): McpWorkspaceStatus {
    const entry = this.entry(workspaceId);
    if (entry.servers === undefined && entry.readError === undefined && !entry.reading) {
      this.read(workspaceId).catch((error: unknown) => console.error("[mcp] read failed", error));
    }
    return this.status(workspaceId);
  }

  /**
   * Reads again, or joins the read already running. A folder whose state is out of date is always
   * read. Otherwise `unless-recent` skips a read that finished in the last 30 s, `folder-shown`
   * reads, and `check-again` reads and makes every other folder count as out of date, since a
   * global server's state is the same in all of them. `check-again` follows a change made in the
   * app, so it never takes the answer of a read that started before it.
   */
  async refresh(workspaceId: string, mode: McpRefreshMode): Promise<McpWorkspaceStatus> {
    const entry = this.entry(workspaceId);
    const recent =
      entry.readAt !== undefined && this.host.now() - entry.readAt < this.options.staleAfterMs;
    if (entry.stale) {
      await this.readAfterChange(workspaceId);
    } else if (mode !== "unless-recent" || !recent) {
      if (mode === "check-again") {
        this.markOthersStale(workspaceId);
        await this.readAfterChange(workspaceId);
      } else {
        await this.read(workspaceId);
      }
    }
    return this.status(workspaceId);
  }

  /**
   * Starts `pi mcp login`; returns at once, with later progress published. A sign-in started on
   * the phone takes over from one that is open on the Mac.
   */
  signIn(
    workspaceId: string,
    scope: McpServerScope,
    name: string,
    options: { readonly onPhone?: boolean } = {},
  ): McpWorkspaceStatus {
    const server = this.requireOAuthServer(workspaceId, scope, name);
    const key = signInKey(workspaceId, server.scope, server.name);
    const running = this.signIns.get(key);
    const takesOver = options.onPhone === true && running?.onPhone === false;
    if (takesOver) {
      running.cancelled = true;
      running.controller.abort();
    }
    if (!running || takesOver) {
      this.entry(workspaceId).actionErrors.delete(name);
      const signIn: RunningSignIn = {
        workspaceId,
        scope: server.scope,
        name,
        origin: server.origin ?? "config",
        controller: new AbortController(),
        phase: "starting",
        cancelled: false,
        onPhone: options.onPhone === true,
        submitted: [],
      };
      this.signIns.set(key, signIn);
      this.publishAffected(signIn);
      this.runSignIn(signIn, key, running?.ended).catch((error: unknown) =>
        console.error("[mcp] sign-in failed", error),
      );
    }
    return this.status(workspaceId);
  }

  /**
   * Gives the redirect that the phone caught to the running phone sign-in. It rejects with the
   * text to show; the sign-in's own result arrives as for any sign-in. `redirected` holds the
   * authorization code, so it goes into no log and no error.
   */
  async finishSignIn(
    workspaceId: string,
    scope: McpServerScope,
    name: string,
    redirected: string,
  ): Promise<void> {
    const signIn = this.signIns.get(signInKey(workspaceId, scope, name));
    const link =
      signIn?.onPhone && !signIn.cancelled && signIn.url ? phoneSignInLink(signIn.url) : undefined;
    if (!signIn || !link) throw new Error(NOT_RUNNING);
    const target = redirectToDeliver(link, redirected);
    if (!target) throw new Error(UNEXPECTED_REDIRECT);
    signIn.submitted.push(...target.searchParams.getAll("code"));
    try {
      await deliverRedirect(target, DELIVER_TIMEOUT_MS);
    } catch {
      // The cause can hold the URL, so it is not kept.
      throw new Error(NOT_FINISHED);
    }
  }

  /** Ends the sign-ins of `name`. A cancel from the phone ends only a sign-in started there. */
  cancelSignIn(
    workspaceId: string,
    name: string,
    options: { readonly onPhone?: boolean } = {},
  ): McpWorkspaceStatus {
    for (const signIn of this.signIns.values()) {
      if (options.onPhone && !signIn.onPhone) continue;
      if (signIn.name === name && this.isVisibleIn(signIn, workspaceId)) {
        signIn.cancelled = true;
        signIn.controller.abort();
      }
    }
    return this.status(workspaceId);
  }

  async signOut(
    workspaceId: string,
    scope: McpServerScope,
    name: string,
  ): Promise<McpWorkspaceStatus> {
    const server = this.requireOAuthServer(workspaceId, scope, name);
    const entry = this.entry(workspaceId);
    entry.actionErrors.delete(name);
    if (server.origin === "bundled") {
      try {
        await this.requireBundled().signOut(workspaceId, name);
      } catch (error) {
        entry.actionErrors.set(name, errorText(error));
      }
    } else {
      const result = await this.host.runMcp(workspaceId, loginArgs("logout", server.scope, name), {
        signal: this.lifetime.signal,
      });
      if (result.exitCode !== 0) {
        entry.actionErrors.set(
          name,
          lastLine(result.stderr) ?? `Sign-out failed (${result.exitCode})`,
        );
      }
    }
    this.markOthersStale(workspaceId);
    await this.readAfterChange(workspaceId);
    return this.status(workspaceId);
  }

  /** Ends running reads and sign-ins; nothing is published afterwards. */
  dispose(): void {
    this.disposed = true;
    this.lifetime.abort();
    for (const signIn of this.signIns.values()) {
      signIn.cancelled = true;
      signIn.controller.abort();
    }
  }

  private async runSignIn(
    signIn: RunningSignIn,
    key: string,
    previous: Promise<void> | undefined,
  ): Promise<void> {
    signIn.ended = this.runLogin(signIn, key, previous);
    await signIn.ended;
    if (this.disposed) return;
    this.markOthersStale(signIn.workspaceId);
    await this.readAfterChange(signIn.workspaceId);
    if (this.disposed) return;
    const server = this.entry(signIn.workspaceId).servers?.find(
      (candidate) => candidate.name === signIn.name && candidate.scope === signIn.scope,
    );
    this.host.signInFinished?.({
      workspaceId: signIn.workspaceId,
      scope: signIn.scope,
      name: signIn.name,
      connected: server?.state === "connected",
    });
  }

  /** Runs pi's sign-in, once the sign-in it takes over from has ended. */
  private async runLogin(
    signIn: RunningSignIn,
    key: string,
    previous: Promise<void> | undefined,
  ): Promise<void> {
    try {
      if (previous) await previous;
      if (signIn.cancelled) return;
      if (signIn.origin === "bundled") await this.runBundledSignIn(signIn);
      else await this.runCliSignIn(signIn);
    } finally {
      if (this.signIns.get(key) === signIn) this.signIns.delete(key);
    }
  }

  private linkKnown(signIn: RunningSignIn, url: string): void {
    if (signIn.url !== undefined) return;
    if (signIn.onPhone) {
      if (signIn.cancelled) return;
      if (!phoneSignInLink(url)) {
        signIn.cancelled = true;
        this.entry(signIn.workspaceId).actionErrors.set(signIn.name, PHONE_UNSUPPORTED);
        signIn.controller.abort();
        return;
      }
    }
    signIn.url = url;
    signIn.phase = "waiting";
    this.publishAffected(signIn);
  }

  /** Runs `pi mcp login`; the link is published once pi prints it. */
  private async runCliSignIn(signIn: RunningSignIn): Promise<void> {
    let output = "";
    try {
      const env = signIn.onPhone ? { PATH: await noBrowserPath() } : undefined;
      const result = await this.host.runMcp(
        signIn.workspaceId,
        loginArgs("login", signIn.scope, signIn.name),
        {
          signal: signIn.controller.signal,
          ...(env ? { env } : {}),
          onStdout: (chunk) => {
            output += chunk;
            const url = signInUrl(output);
            if (url) this.linkKnown(signIn, url);
          },
        },
      );
      if (!signIn.cancelled && result.exitCode !== 0) {
        this.entry(signIn.workspaceId).actionErrors.set(
          signIn.name,
          this.signInError(
            signIn,
            lastLine(result.stderr) ?? `Sign-in failed (${result.exitCode})`,
          ),
        );
      }
    } catch (error) {
      this.entry(signIn.workspaceId).actionErrors.set(
        signIn.name,
        this.signInError(
          signIn,
          redactUrlsInText(error instanceof Error ? error.message : String(error)),
        ),
      );
    }
  }

  /** Signs in to a bundled server in-process; the link is published as soon as pi makes it. */
  private async runBundledSignIn(signIn: RunningSignIn): Promise<void> {
    try {
      await this.requireBundled().signIn(signIn.workspaceId, signIn.name, {
        signal: signIn.controller.signal,
        onUrl: (url) => this.linkKnown(signIn, url),
        openBrowser: !signIn.onPhone,
      });
    } catch (error) {
      if (!signIn.cancelled) {
        this.entry(signIn.workspaceId).actionErrors.set(
          signIn.name,
          this.signInError(signIn, errorText(error)),
        );
      }
    }
  }

  private signInError(signIn: RunningSignIn, text: string): string {
    return withoutValues(text, signIn.submitted);
  }

  private requireBundled(): BundledMcpHost {
    if (!this.host.bundled) throw new Error("The app ships no MCP servers");
    return this.host.bundled;
  }

  private requireOAuthServer(
    workspaceId: string,
    scope: McpServerScope,
    name: string,
  ): McpServerStatus {
    const server = this.entry(workspaceId).servers?.find(
      (candidate) => candidate.name === name && candidate.scope === scope,
    );
    if (!server?.usesOAuth) {
      throw new Error(`MCP server "${name}" does not sign in with OAuth`);
    }
    return server;
  }

  private entry(workspaceId: string): WorkspaceEntry {
    let entry = this.entries.get(workspaceId);
    if (!entry) {
      entry = { actionErrors: new Map() };
      this.entries.set(workspaceId, entry);
    }
    return entry;
  }

  /** A global server's sign-in shows in every folder; a project server's only in its own. */
  private isVisibleIn(signIn: RunningSignIn, workspaceId: string): boolean {
    return signIn.scope === "global" || signIn.workspaceId === workspaceId;
  }

  private publishAffected(signIn: RunningSignIn): void {
    if (this.disposed) return;
    for (const workspaceId of this.entries.keys()) {
      if (this.isVisibleIn(signIn, workspaceId)) this.host.publish(this.status(workspaceId));
    }
  }

  private status(workspaceId: string): McpWorkspaceStatus {
    const entry = this.entry(workspaceId);
    const signIns: McpSignInProgress[] = [...this.signIns.values()]
      .filter((signIn) => this.isVisibleIn(signIn, workspaceId))
      .map((signIn) => ({
        name: signIn.name,
        phase: signIn.phase,
        ...(signIn.url ? { url: signIn.url } : {}),
        ...(signIn.onPhone ? { onPhone: true as const } : {}),
      }));
    return {
      workspaceId,
      checking: entry.reading !== undefined,
      ...(entry.servers
        ? {
            servers: entry.servers.map((server) => {
              const error = entry.actionErrors.get(server.name);
              return server.state !== "connected" && error ? { ...server, error } : server;
            }),
          }
        : {}),
      ...(entry.readError === undefined ? {} : { readError: entry.readError }),
      signIns,
    };
  }

  private markOthersStale(workspaceId: string): void {
    for (const [id, entry] of this.entries) {
      if (id !== workspaceId) entry.stale = true;
    }
  }

  /** After a change made in the app, a read that started earlier may show the old state. */
  private async readAfterChange(workspaceId: string): Promise<void> {
    const running = this.entry(workspaceId).reading;
    if (running) await running;
    await this.read(workspaceId);
  }

  private read(workspaceId: string): Promise<void> {
    const entry = this.entry(workspaceId);
    if (entry.reading) return entry.reading;
    const reading = this.performRead(workspaceId, entry).finally(() => {
      entry.reading = undefined;
      entry.readAt = this.host.now();
      if (!this.disposed) this.host.publish(this.status(workspaceId));
    });
    entry.reading = reading;
    if (!this.disposed) this.host.publish(this.status(workspaceId));
    return reading;
  }

  private async performRead(workspaceId: string, entry: WorkspaceEntry): Promise<void> {
    entry.stale = false;
    const [configured, bundled] = await Promise.allSettled([
      this.readConfigured(workspaceId),
      this.readBundled(workspaceId),
    ]);
    const configuredServers =
      configured.status === "fulfilled" && "servers" in configured.value
        ? configured.value.servers
        : [];
    const bundledServers = bundled.status === "fulfilled" ? bundled.value : [];
    entry.servers = [...configuredServers, ...bundledServers];
    const readError =
      configured.status === "rejected"
        ? errorText(configured.reason)
        : "readError" in configured.value
          ? configured.value.readError
          : bundled.status === "rejected"
            ? errorText(bundled.reason)
            : undefined;
    if (readError === undefined) delete entry.readError;
    else entry.readError = readError;
    for (const server of entry.servers) {
      if (server.state === "connected") entry.actionErrors.delete(server.name);
    }
  }

  /**
   * The bundled servers no `mcp.json` server replaces: those switched on as pi's MCP classes find
   * them, those switched off as `disabled`, without connecting.
   */
  private async readBundled(workspaceId: string): Promise<McpServerStatus[]> {
    const bundled = this.host.bundled;
    if (!bundled) return [];
    // A host that answers at once adds no wait before the read starts.
    const names = bundled.configuredNames(workspaceId);
    const configured = new Set((names instanceof Promise ? await names : names).map(mcpNamespace));
    const servers = bundled
      .servers()
      .filter((server) => !configured.has(mcpNamespace(server.name)));
    const enabled = servers.filter((server) => server.enabled).map((server) => server.name);
    const reads = enabled.length > 0 ? await bundled.read(workspaceId, enabled) : [];
    return servers.map((server): McpServerStatus => {
      const read = reads.find((candidate) => candidate.name === server.name);
      return {
        name: server.name,
        scope: "global",
        origin: "bundled",
        enabled: server.enabled,
        state: server.enabled ? (read?.state ?? "failed") : "disabled",
        toolCount: read?.toolCount ?? 0,
        ...(read?.error ? { error: redactUrlsInText(read.error) } : {}),
        usesOAuth: read?.usesOAuth ?? false,
      };
    });
  }

  /** The folder's `mcp.json` servers as `pi mcp list --json` reports them. */
  private async readConfigured(
    workspaceId: string,
  ): Promise<{ readonly servers: McpServerStatus[] } | { readonly readError: string }> {
    // Nothing to connect to, so no pi process is started for it.
    const hasEnabled = this.host.hasEnabledServers(workspaceId);
    if (!(hasEnabled instanceof Promise ? await hasEnabled : hasEnabled)) return { servers: [] };
    const oauthServers = this.host.oauthServers(workspaceId);
    const oauth = new Set(
      (oauthServers instanceof Promise ? await oauthServers : oauthServers).map((server) =>
        signInKey(workspaceId, server.scope, server.name),
      ),
    );
    // `mcp list --json` exits 1 when a server is not connected, and still prints the list.
    const result = await this.host.runMcp(workspaceId, ["list", "--json"], {
      signal: this.lifetime.signal,
    });
    const servers = parseMcpListing(result.stdout, (name, scope) =>
      oauth.has(signInKey(workspaceId, scope, name)),
    );
    return servers
      ? { servers }
      : {
          readError:
            lastLine(result.stderr) ?? `pi exited with code ${result.exitCode} and printed no list`,
        };
  }
}

function errorText(error: unknown): string {
  return redactUrlsInText(error instanceof Error ? error.message : String(error));
}

function signInKey(workspaceId: string, scope: McpServerScope, name: string): string {
  return scope === "global" ? `global:${name}` : `${workspaceId}:${name}`;
}

function loginArgs(command: "login" | "logout", scope: McpServerScope, name: string): string[] {
  // "--" keeps a server name that starts with "-" from being read as an option.
  return [command, ...(scope === "project" ? ["-l"] : []), "--", name];
}

/** The authorization link `pi mcp login` prints on the line after "in your browser:". */
export function signInUrl(stdout: string): string | undefined {
  const match = /in your browser:\r?\n(https?:\/\/\S+)/.exec(stdout);
  return match?.[1];
}

/** The last line of pi's output, with the credentials a URL in it may carry removed. */
function lastLine(text: string): string | undefined {
  const line = text
    .split("\n")
    .map((candidate) => candidate.trim())
    .filter(Boolean)
    .at(-1);
  return line === undefined ? undefined : redactUrlsInText(line);
}

/** Reads `pi mcp list --json`; undefined when the output is not the list pi prints. */
export function parseMcpListing(
  stdout: string,
  usesOAuth: (name: string, scope: McpServerScope) => boolean,
): McpServerStatus[] | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  const list = isRecord(parsed) ? parsed.servers : undefined;
  if (!Array.isArray(list)) return undefined;
  const servers: McpServerStatus[] = [];
  for (const item of list as unknown[]) {
    if (!isRecord(item)) return undefined;
    const { name, scope, state, tools, error, authProvider } = item;
    if (
      typeof name !== "string" ||
      (scope !== "global" && scope !== "project") ||
      typeof state !== "string" ||
      !CONNECTION_STATES.includes(state)
    ) {
      return undefined;
    }
    servers.push({
      name,
      scope,
      state: state as McpConnectionState,
      toolCount: Array.isArray(tools) ? tools.length : 0,
      ...(typeof error === "string" && error ? { error: redactUrlsInText(error) } : {}),
      usesOAuth: usesOAuth(name, scope),
      ...(typeof authProvider === "string" ? { authProvider } : {}),
    });
  }
  return servers;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
