import { randomUUID } from "node:crypto";
import { sessionKey } from "@pi-gui/session-driver";
import type { HostUiRequest, SessionRef } from "@pi-gui/session-driver";
import type {
  McpCardAction,
  McpRefreshMode,
  McpServerScope,
  McpWorkspaceStatus,
} from "../../contracts/ipc";
import type {
  TimelineMcpCard,
  TimelineMcpCardRow,
  TranscriptMessage,
} from "../../contracts/timeline-types";
import type { McpAttentionHost, McpServerRequestAnswer, McpUseAnswer } from "@pi-gui/pi-sdk-driver";
import { mcpNamespace } from "./bundled-mcp-servers";
import { callNamesServer, mcpAttentionHint, NO_MCP_ATTENTION_TEXT } from "./mcp-use";
import type { McpSignInResult } from "./mcp-status-owner";
import type { McpAttentionWarning } from "./mcp-attention-warning";
import type { DesktopMcpWait } from "../../contracts/desktop-state";
import { phoneSignInLink } from "./phone-sign-in";

/** What the cards need from the app: shared MCP state, pi's commands, and a transcript publish. */
export interface McpThreadCardsHost {
  /** The folder's shared MCP state; undefined before the app has an owner for it. */
  readonly status: (workspaceId: string) => McpWorkspaceStatus | undefined;
  readonly refresh: (workspaceId: string, mode: McpRefreshMode) => Promise<unknown>;
  readonly signIn: (
    workspaceId: string,
    scope: McpServerScope,
    name: string,
    options: { readonly onPhone?: boolean },
  ) => void;
  readonly finishSignIn: (
    workspaceId: string,
    scope: McpServerScope,
    name: string,
    redirected: string,
  ) => Promise<void>;
  /** With `onPhone`, ends only a sign-in started on the phone. */
  readonly cancelSignIn: (
    workspaceId: string,
    name: string,
    options?: { readonly onPhone?: boolean },
  ) => void;
  /** Runs an extension command in the thread without a user message. */
  readonly runCommand: (sessionRef: SessionRef, command: string) => Promise<void>;
  /** The thread's transcript changed; publish it if a window shows it. */
  readonly publish: (sessionRef: SessionRef) => void;
  /** The folder's server descriptions by server name (`mcp.json` ones win over bundled ones). */
  readonly descriptions: (workspaceId: string) => Promise<ReadonlyMap<string, string>>;
  readonly now: () => string;
  /** Every server the thread's run waits for now; empty once it waits for none. */
  readonly waitsChanged: (sessionRef: SessionRef, waits: readonly DesktopMcpWait[]) => void;
  /** The thread's run started to wait for servers it did not wait for before. */
  readonly waitStarted: (sessionRef: SessionRef, servers: readonly string[]) => void;
}

/** The transcript item a card follows. `pending`: the transcript was not read yet; `end`: lost. */
export type McpCardAnchor =
  { readonly after: string; readonly fallbacks?: readonly string[] } | "start" | "pending" | "end";

/** Items the app adds locally (such as "Resumed session") vanish when the file is read again, so a card also remembers the items before its anchor. */
const ANCHOR_FALLBACKS = 8;

interface RowRecord {
  name: string;
  kind: "needs-auth" | "failed";
  /** Pi's error from the warning, for a failed server. */
  error?: string;
  skipped: boolean;
  /** This thread's own pi session reconnected the server. */
  reconnected: boolean;
  /** The last reconnect in this thread failed, whatever the folder's own probe says. */
  reconnectFailed: boolean;
  checking: boolean;
  /** Why the last sign-in start or check did not work. */
  actionError?: string;
}

/** A tool call of the agent that waits for the named servers to be reconnected or skipped. */
interface Hold {
  readonly names: readonly string[];
  readonly settle: (answer: McpUseAnswer) => void;
}

interface CardRecord {
  readonly id: string;
  anchor: McpCardAnchor;
  /** The anchor was set when the card was first placed resolved, and no longer follows the end. */
  pinned?: boolean;
  readonly createdAt: string;
  readonly configLines: string[];
  readonly rows: RowRecord[];
  item?: { readonly signature: string; readonly value: TimelineMcpCard };
}

type ReconnectResult = { readonly ok: true } | { readonly ok: false; readonly message: string };

interface PendingReconnect {
  readonly name: string;
  readonly settle: (result: ReconnectResult) => void;
}

export interface McpSessionCards {
  readonly ref: SessionRef;
  readonly cards: CardRecord[];
  /** Reconnects in one thread run one after another, so each notify belongs to one command. */
  reconnects: Promise<unknown>;
  pending?: PendingReconnect;
  holds: Hold[];
  /** The id of each server's wait, by server name. */
  readonly waitIds: Map<string, string>;
  placed?: {
    readonly base: readonly TranscriptMessage[];
    readonly loaded: boolean;
    readonly items: readonly TimelineMcpCard[];
    readonly result: readonly TranscriptMessage[];
  };
}

/** How long to wait for pi's report after its reconnect command returned. */
const REPORT_WAIT_MS = 5_000;

/**
 * The MCP cards of every thread: pi's "MCP servers need attention" warning turned into rows the
 * person can act on. The cards live here, not in pi's session file; they are placed into a
 * thread's transcript each time it is published, so a reload from the file keeps them. What a row
 * shows is worked out when it is asked for, from the shared MCP state of the thread's folder and
 * from what happened in this thread, so every thread follows a sign-in made in another.
 */
export class McpThreadCards {
  constructor(
    private readonly host: McpThreadCardsHost,
    private readonly sessions: Map<string, McpSessionCards>,
  ) {}

  /** Adds the warning to the thread's open card, or starts a card at `anchor`. */
  acceptWarning(sessionRef: SessionRef, warning: McpAttentionWarning, anchor: McpCardAnchor): void {
    const session = this.session(sessionRef);
    let card = session.cards.find((candidate) => !this.isResolved(sessionRef, candidate));
    if (!card) {
      card = {
        id: `mcp-card:${randomUUID()}`,
        anchor,
        createdAt: this.host.now(),
        configLines: [],
        rows: [],
      };
      session.cards.push(card);
    }
    for (const line of warning.configLines) {
      if (!card.configLines.includes(line)) card.configLines.push(line);
    }
    for (const server of warning.servers) {
      const existing = card.rows.find((row) => row.name === server.name);
      const fresh = { reconnected: false, reconnectFailed: false, checking: false };
      if (existing) {
        Object.assign(existing, fresh, { kind: server.kind });
        delete existing.actionError;
        if (server.error === undefined) delete existing.error;
        else existing.error = server.error;
      } else {
        card.rows.push({
          name: server.name,
          kind: server.kind,
          ...(server.error === undefined ? {} : { error: server.error }),
          skipped: false,
          ...fresh,
        });
      }
    }
    this.changed(sessionRef);
  }

  /**
   * Takes pi's answer to a reconnect the app asked for, so it is not shown as a toast.
   * False for any other notice.
   */
  captureNotify(
    sessionRef: SessionRef,
    request: Extract<HostUiRequest, { readonly kind: "notify" }>,
  ): boolean {
    const pending = this.sessions.get(sessionKey(sessionRef))?.pending;
    if (!pending) return false;
    if (request.level === "error") {
      pending.settle({ ok: false, message: request.message });
      return true;
    }
    if (
      (request.level ?? "info") === "info" &&
      request.message.startsWith(`Reconnected to MCP server "${pending.name}"`)
    ) {
      pending.settle({ ok: true });
      return true;
    }
    return false;
  }

  forget(key: string): void {
    const session = this.sessions.get(key);
    if (!session) return;
    for (const hold of session.holds) hold.settle({});
    this.sessions.delete(key);
    this.host.waitsChanged(session.ref, []);
  }

  /** The thread's rows that still need the user: first row of each name. */
  private openRows(session: McpSessionCards): RowRecord[] {
    const rows: RowRecord[] = [];
    for (const row of session.cards.flatMap((card) => card.rows)) {
      if (rows.some((seen) => seen.name === row.name)) continue;
      const { state } = this.rowState(session.ref, row);
      if (!row.skipped && state !== "connected" && state !== "skipped") rows.push(row);
    }
    return rows;
  }

  private hold(
    session: McpSessionCards,
    names: readonly string[],
    signal: AbortSignal,
  ): Promise<McpUseAnswer> {
    return new Promise<McpUseAnswer>((resolve) => {
      const onAbort = () => {
        session.holds = session.holds.filter((candidate) => candidate !== hold);
        resolve({});
        this.changed(session.ref);
      };
      const hold: Hold = {
        names,
        settle: (answer) => {
          signal.removeEventListener("abort", onAbort);
          resolve(answer);
        },
      };
      if (signal.aborted) {
        resolve({});
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
      const fresh = names.filter((name) => !session.waitIds.has(name));
      session.holds.push(hold);
      this.changed(session.ref);
      const started = fresh.filter((name) => session.waitIds.has(name));
      if (started.length > 0) this.host.waitStarted(session.ref, started);
    });
  }

  /** A tool call of the agent: waits when it names a server whose row is open. */
  async holdForUse(
    sessionRef: SessionRef,
    toolName: string,
    input: unknown,
    signal: AbortSignal,
  ): Promise<McpUseAnswer> {
    const session = this.sessions.get(sessionKey(sessionRef));
    if (!session) return {};
    const names = this.openRows(session)
      .filter((row) => callNamesServer(row.name, toolName, input))
      .map((row) => row.name);
    return names.length === 0 ? {} : this.hold(session, names, signal);
  }

  /** `request_mcp_server`: waits for the named server's row through the same hold. */
  async holdForRequest(
    sessionRef: SessionRef,
    server: string,
    signal: AbortSignal,
  ): Promise<McpServerRequestAnswer> {
    const session = this.sessions.get(sessionKey(sessionRef));
    const same = (name: string) =>
      mcpNamespace(name).toLowerCase() === mcpNamespace(server).toLowerCase();
    const skipped = session?.cards
      .flatMap((card) => card.rows)
      .find((row) => same(row.name) && row.skipped);
    const row = session
      ? this.openRows(session).find((candidate) => same(candidate.name))
      : undefined;
    if (!session || !row) {
      // The folder's server list may not be read yet, so an unknown name gets the same answer.
      const first = skipped
        ? skipText([skipped.name])
        : `MCP server "${server}" does not need sign-in or a reconnect in this thread.`;
      return { text: `${first}\n\n${(await this.hint(sessionRef)) ?? NO_MCP_ATTENTION_TEXT}` };
    }
    const answer = await this.hold(session, [row.name], signal);
    const text = signal.aborted
      ? "The run was stopped."
      : (answer.block ??
        `MCP server "${row.name}" is connected now. Search for its tools again with tool_search.`);
    return { text };
  }

  /** What the agent's note says about the thread's open rows. */
  async hint(sessionRef: SessionRef): Promise<string | undefined> {
    const session = this.sessions.get(sessionKey(sessionRef));
    if (!session) return undefined;
    const rows = this.openRows(session);
    if (rows.length === 0) return undefined;
    const descriptions = await this.host.descriptions(sessionRef.workspaceId);
    return mcpAttentionHint(
      rows.map((row) => {
        const { state } = this.rowState(sessionRef, row);
        return {
          name: row.name,
          kind:
            state === "failed" || state === "checking"
              ? ("failed" as const)
              : ("needs-auth" as const),
          description: descriptions.get(row.name),
        };
      }),
    );
  }

  /** Lets the calls that wait go on, or tells them the server is not available. */
  private settleHolds(session: McpSessionCards): void {
    if (session.holds.length === 0) return;
    const rowOf = (name: string) =>
      session.cards.flatMap((card) => card.rows).find((row) => row.name === name);
    for (const hold of [...session.holds]) {
      const unavailable: string[] = [];
      let ready = true;
      for (const name of hold.names) {
        const row = rowOf(name);
        if (!row) continue;
        if (row.skipped || this.serverStatus(session.ref.workspaceId, name)?.state === "disabled") {
          unavailable.push(name);
        } else if (row.reconnected) {
          continue;
        } else {
          ready = false;
          if (
            this.rowState(session.ref, row).state === "connected" &&
            !row.checking &&
            !row.reconnectFailed
          ) {
            this.reconnectInBackground(session.ref, row);
          }
        }
      }
      if (!ready) continue;
      session.holds = session.holds.filter((candidate) => candidate !== hold);
      hold.settle(unavailable.length === 0 ? {} : { block: skipText(unavailable) });
    }
  }

  /** The cards changed: settle the calls that wait, then publish the thread. */
  private changed(sessionRef: SessionRef): void {
    const session = this.sessions.get(sessionKey(sessionRef));
    if (session) {
      this.settleHolds(session);
      this.host.waitsChanged(sessionRef, this.waitsOf(session));
    }
    this.host.publish(sessionRef);
  }

  /** One wait for each server that a call of the thread still waits for. */
  private waitsOf(session: McpSessionCards): DesktopMcpWait[] {
    const waits: DesktopMcpWait[] = [];
    const held = new Set(session.holds.flatMap((hold) => hold.names));
    for (const name of held) {
      const wait = this.waitFor(session, name);
      if (wait) waits.push(wait);
    }
    for (const name of [...session.waitIds.keys()]) {
      if (!waits.some((wait) => wait.server === name)) session.waitIds.delete(name);
    }
    return waits;
  }

  private waitFor(session: McpSessionCards, name: string): DesktopMcpWait | undefined {
    const row = session.cards.flatMap((card) => card.rows).find((each) => each.name === name);
    if (!row || row.skipped || row.reconnected) return undefined;
    const view = this.rowState(session.ref, row);
    if (view.state === "skipped") return undefined;
    let id = session.waitIds.get(name);
    if (!id) {
      id = `mcp-wait:${randomUUID()}`;
      session.waitIds.set(name, id);
    }
    const wait = { id, server: name };
    const error = view.error ? { error: view.error } : {};
    switch (view.state) {
      // Connected in the folder, but this thread's own reconnect has not succeeded yet.
      case "connected":
      case "checking":
        return { ...wait, state: "checking" };
      case "failed":
        return { ...wait, state: "failed", ...error };
      case "needs-auth":
        return { ...wait, state: view.canSignIn ? "needs-sign-in" : "failed", ...error };
      case "signing-in": {
        const signIn = this.host
          .status(session.ref.workspaceId)
          ?.signIns.find((each) => each.name === name);
        if (!signIn?.onPhone) return { ...wait, state: "on-mac" };
        const link = signIn.url ? phoneSignInLink(signIn.url) : undefined;
        return link
          ? {
              ...wait,
              state: "sign-in-open",
              signIn: { url: signIn.url!, redirect: link.redirect },
            }
          : { ...wait, state: "starting" };
      }
    }
  }

  /**
   * The transcript with the thread's cards placed in it. An open card follows the last item; a
   * resolved card stays after the item that was last while it was open.
   */
  placeInto(
    sessionRef: SessionRef,
    transcript: readonly TranscriptMessage[],
    transcriptLoaded: boolean,
  ): readonly TranscriptMessage[] {
    const session = this.sessions.get(sessionKey(sessionRef));
    if (!session || session.cards.length === 0) return transcript;
    const items = session.cards.map((card) => this.itemOf(sessionRef, card));
    if (transcriptLoaded) {
      const last = transcript.at(-1);
      const tail: McpCardAnchor = last
        ? {
            after: last.id,
            fallbacks: transcript
              .slice(-1 - ANCHOR_FALLBACKS, -1)
              .reverse()
              .map((item) => item.id),
          }
        : "start";
      session.cards.forEach((card, index) => {
        if (!items[index]!.resolved) {
          card.anchor = tail;
          card.pinned = false;
        } else if (!card.pinned) {
          card.anchor = tail;
          card.pinned = true;
        }
      });
    }
    const placed = session.placed;
    if (
      placed &&
      placed.base === transcript &&
      placed.loaded === transcriptLoaded &&
      placed.items.length === items.length &&
      placed.items.every((item, index) => item === items[index])
    ) {
      return placed.result;
    }

    const known = new Set(transcript.map((item) => item.id));
    const after = new Map<string, TimelineMcpCard[]>();
    const atStart: TimelineMcpCard[] = [];
    const atEnd: TimelineMcpCard[] = [];
    session.cards.forEach((card, index) => {
      const item = items[index]!;
      const { anchor } = card;
      if (!item.resolved) atEnd.push(item);
      else if (anchor === "start") atStart.push(item);
      else if (typeof anchor === "object") {
        const target = [anchor.after, ...(anchor.fallbacks ?? [])].find((id) => known.has(id));
        if (target) after.set(target, [...(after.get(target) ?? []), item]);
        else atEnd.push(item);
      } else atEnd.push(item);
    });
    const result: TranscriptMessage[] = [...atStart];
    for (const item of transcript) {
      result.push(item, ...(after.get(item.id) ?? []));
    }
    result.push(...atEnd);
    session.placed = { base: transcript, loaded: transcriptLoaded, items, result };
    return result;
  }

  async run(
    sessionRef: SessionRef,
    name: string,
    action: McpCardAction,
    options: { readonly onPhone?: boolean } = {},
  ): Promise<void> {
    const row = this.openRow(sessionRef, name);
    if (!row) return;
    switch (action) {
      case "skip":
        row.skipped = true;
        this.changed(sessionRef);
        return;
      case "cancel-sign-in":
        this.host.cancelSignIn(sessionRef.workspaceId, name, options);
        return;
      case "sign-in":
        await this.startSignIn(sessionRef, row, options);
        return;
      case "check-again":
        await this.checkAgain(sessionRef, row);
        return;
    }
  }

  /** The shared state of a folder changed: its threads' cards may read differently now. */
  statusChanged(status: McpWorkspaceStatus): void {
    for (const session of this.sessions.values()) {
      if (session.ref.workspaceId === status.workspaceId) this.changed(session.ref);
    }
  }

  /**
   * A sign-in finished. Every thread that lists the server reconnects it, so its tools are there
   * before the next prompt, and folders that share the server read their state again.
   */
  signInFinished(result: McpSignInResult): void {
    if (!result.connected) return;
    const folders = new Set<string>();
    for (const session of [...this.sessions.values()]) {
      if (!this.seesServer(session.ref, result.scope, result.workspaceId)) continue;
      const row = session.cards
        .flatMap((card) => card.rows)
        .find((candidate) => candidate.name === result.name && !candidate.skipped);
      // A waiting call may have started this reconnect already; a second one would close the
      // connection under the call that goes on after the first.
      if (!row || row.checking || row.reconnected) continue;
      if (session.ref.workspaceId !== result.workspaceId) folders.add(session.ref.workspaceId);
      this.reconnectInBackground(session.ref, row);
    }
    for (const workspaceId of folders) {
      this.host
        .refresh(workspaceId, "unless-recent")
        .catch((error: unknown) => console.error("[mcp] read after sign-in failed", error));
    }
  }

  /** Passes on the address a phone sign-in's page redirected to; rejects with the text to show. */
  async finishSignIn(sessionRef: SessionRef, name: string, redirected: string): Promise<void> {
    const scope = this.serverStatus(sessionRef.workspaceId, name)?.scope ?? "project";
    await this.host.finishSignIn(sessionRef.workspaceId, scope, name, redirected);
  }

  private async startSignIn(
    sessionRef: SessionRef,
    row: RowRecord,
    options: { readonly onPhone?: boolean },
  ): Promise<void> {
    delete row.actionError;
    try {
      let server = this.serverStatus(sessionRef.workspaceId, row.name);
      if (!server) {
        await this.host.refresh(sessionRef.workspaceId, "unless-recent");
        server = this.serverStatus(sessionRef.workspaceId, row.name);
      }
      if (!server) throw new Error(`pi has not listed MCP server "${row.name}" yet. Try again.`);
      this.host.signIn(sessionRef.workspaceId, server.scope, row.name, options);
    } catch (error) {
      row.actionError = error instanceof Error ? error.message : String(error);
      this.changed(sessionRef);
    }
  }

  private async checkAgain(sessionRef: SessionRef, row: RowRecord): Promise<void> {
    if (row.checking) return;
    const ok = await this.reconnectRow(sessionRef, row);
    if (!ok) return;
    const scope = this.serverStatus(sessionRef.workspaceId, row.name)?.scope ?? "project";
    this.host
      .refresh(sessionRef.workspaceId, "check-again")
      .catch((error: unknown) => console.error("[mcp] read after check failed", error));
    const origin = sessionKey(sessionRef);
    for (const [key, session] of [...this.sessions]) {
      if (key === origin || !this.seesServer(session.ref, scope, sessionRef.workspaceId)) continue;
      const other = session.cards
        .flatMap((card) => card.rows)
        .find(
          (candidate) =>
            candidate.name === row.name &&
            candidate.kind === "failed" &&
            !candidate.skipped &&
            !candidate.reconnected &&
            !candidate.checking,
        );
      if (other) this.reconnectInBackground(session.ref, other);
    }
  }

  private reconnectInBackground(sessionRef: SessionRef, row: RowRecord): void {
    this.reconnectRow(sessionRef, row).catch((error: unknown) =>
      console.error("[mcp] reconnect failed", error),
    );
  }

  /** Reconnects the row's server in the thread; the row shows the check while it runs. */
  private async reconnectRow(sessionRef: SessionRef, row: RowRecord): Promise<boolean> {
    row.checking = true;
    delete row.actionError;
    this.changed(sessionRef);
    let result: ReconnectResult;
    try {
      result = await this.reconnect(sessionRef, row.name);
    } finally {
      row.checking = false;
    }
    if (result.ok) {
      row.reconnected = true;
      row.reconnectFailed = false;
    } else {
      row.actionError = result.message;
      row.reconnectFailed = true;
    }
    this.changed(sessionRef);
    return result.ok;
  }

  /** Runs `/mcp reconnect` in the thread and returns what pi said about it. */
  private reconnect(sessionRef: SessionRef, name: string): Promise<ReconnectResult> {
    const session = this.session(sessionRef);
    const attempt = session.reconnects.then(() => this.runReconnect(session, name));
    session.reconnects = attempt.catch(() => undefined);
    return attempt;
  }

  private async runReconnect(session: McpSessionCards, name: string): Promise<ReconnectResult> {
    let settle: (result: ReconnectResult) => void = () => undefined;
    const reported = new Promise<ReconnectResult>((resolve) => {
      settle = resolve;
    });
    session.pending = { name, settle };
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await this.host.runCommand(session.ref, `/mcp reconnect ${name}`);
      const silence = new Promise<ReconnectResult>((resolve) => {
        timer = setTimeout(
          () => resolve({ ok: false, message: "pi did not say whether it reconnected." }),
          REPORT_WAIT_MS,
        );
      });
      return await Promise.race([reported, silence]);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    } finally {
      clearTimeout(timer);
      session.pending = undefined;
    }
  }

  /** A global server is the same in every folder; a project server only in its own. */
  private seesServer(
    sessionRef: SessionRef,
    scope: McpServerScope,
    serverWorkspaceId: string,
  ): boolean {
    return scope === "global" || sessionRef.workspaceId === serverWorkspaceId;
  }

  private session(sessionRef: SessionRef): McpSessionCards {
    const key = sessionKey(sessionRef);
    let session = this.sessions.get(key);
    if (!session) {
      session = {
        ref: sessionRef,
        cards: [],
        reconnects: Promise.resolve(),
        holds: [],
        waitIds: new Map(),
      };
      this.sessions.set(key, session);
    }
    return session;
  }

  private openRow(sessionRef: SessionRef, name: string): RowRecord | undefined {
    return this.sessions
      .get(sessionKey(sessionRef))
      ?.cards.flatMap((card) => card.rows)
      .find((row) => row.name === name && !row.skipped);
  }

  private serverStatus(workspaceId: string, name: string) {
    const servers = this.host.status(workspaceId)?.servers ?? [];
    return (
      servers.find((server) => server.name === name && server.scope === "project") ??
      servers.find((server) => server.name === name)
    );
  }

  private isResolved(sessionRef: SessionRef, card: CardRecord): boolean {
    return card.rows.every((row) => {
      const { state } = this.rowState(sessionRef, row);
      return state === "connected" || state === "skipped";
    });
  }

  private rowState(sessionRef: SessionRef, row: RowRecord): TimelineMcpCardRow {
    const holding = this.sessions
      .get(sessionKey(sessionRef))
      ?.holds.some((hold) => hold.names.includes(row.name));
    const base = {
      name: row.name,
      kind: row.kind,
      canSignIn: true,
      ...(holding ? { holding: true as const } : {}),
    } as const;
    if (row.skipped) return { ...base, state: "skipped" };
    // A server switched off in Settings (such as a bundled one) is not connected in any thread, so
    // it no longer holds the thread up.
    if (this.serverStatus(sessionRef.workspaceId, row.name)?.state === "disabled") {
      return { ...base, state: "skipped" };
    }
    if (row.kind === "failed") {
      if (row.reconnected) return { ...base, state: "connected" };
      if (row.checking) return { ...base, state: "checking" };
      const error = row.actionError ?? row.error;
      return { ...base, state: "failed", ...(error ? { error } : {}) };
    }
    const status = this.host.status(sessionRef.workspaceId);
    const server = this.serverStatus(sessionRef.workspaceId, row.name);
    if (server?.state === "connected") {
      if (row.reconnectFailed && row.checking) return { ...base, state: "checking" };
      if (row.reconnectFailed && !row.reconnected) {
        return { ...base, state: "failed", ...(row.actionError ? { error: row.actionError } : {}) };
      }
      return { ...base, state: "connected" };
    }
    const signIn = status?.signIns.find((candidate) => candidate.name === row.name);
    if (signIn) {
      return {
        ...base,
        state: "signing-in",
        signIn: { phase: signIn.phase, ...(signIn.url ? { url: signIn.url } : {}) },
      };
    }
    const error = row.actionError ?? server?.error;
    return {
      ...base,
      canSignIn: server?.usesOAuth ?? true,
      state: "needs-auth",
      ...(error ? { error } : {}),
    };
  }

  /** The card as the window shows it; the same object while nothing on it changed. */
  private itemOf(sessionRef: SessionRef, card: CardRecord): TimelineMcpCard {
    const rows = card.rows.map((row) => this.rowState(sessionRef, row));
    const resolved = rows.every((row) => row.state === "connected" || row.state === "skipped");
    const holding = rows.some((row) => row.holding);
    const signature = JSON.stringify([card.configLines, rows, resolved, holding]);
    if (card.item?.signature !== signature) {
      card.item = {
        signature,
        value: {
          kind: "mcp-card",
          id: card.id,
          createdAt: card.createdAt,
          configLines: [...card.configLines],
          rows,
          resolved,
          holding,
        },
      };
    }
    return card.item.value;
  }
}

function skipText(names: readonly string[]): string {
  const quoted = names.map((name) => `"${name}"`).join(", ");
  return names.length === 1
    ? `MCP server ${quoted} is not available in this thread: the user skipped it. Continue without it.`
    : `MCP servers ${quoted} are not available in this thread: the user skipped them. Continue without them.`;
}
