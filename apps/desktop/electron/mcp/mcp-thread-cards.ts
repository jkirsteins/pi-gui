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
import type { McpSignInResult } from "./mcp-status-owner";
import type { McpAttentionWarning } from "./mcp-attention-warning";

/** What the cards need from the app: shared MCP state, pi's commands, and a transcript publish. */
export interface McpThreadCardsHost {
  /** The folder's shared MCP state; undefined before the app has an owner for it. */
  readonly status: (workspaceId: string) => McpWorkspaceStatus | undefined;
  readonly refresh: (workspaceId: string, mode: McpRefreshMode) => Promise<unknown>;
  readonly signIn: (workspaceId: string, scope: McpServerScope, name: string) => void;
  readonly cancelSignIn: (workspaceId: string, name: string) => void;
  /** Runs an extension command in the thread without a user message. */
  readonly runCommand: (sessionRef: SessionRef, command: string) => Promise<void>;
  /** The thread's transcript changed; publish it if a window shows it. */
  readonly publish: (sessionRef: SessionRef) => void;
  readonly now: () => string;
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
  checking: boolean;
  /** Why the last sign-in start or check did not work. */
  actionError?: string;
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
  placed?: {
    readonly base: readonly TranscriptMessage[];
    readonly loaded: boolean;
    readonly items: readonly TimelineMcpCard[];
    readonly result: readonly TranscriptMessage[];
  };
}

/** How long to wait for pi's report after its reconnect command returned. */
const REPORT_WAIT_MS = 5_000;

export const MCP_SEND_BLOCKED_MESSAGE =
  "MCP servers in this thread must be signed in, reconnected or skipped before you can send.";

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
      const fresh = { reconnected: false, checking: false };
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
    this.host.publish(sessionRef);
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
    this.sessions.delete(key);
  }

  /** Why the thread cannot send, or undefined when no card has an open row. */
  sendBlock(sessionRef: SessionRef): string | undefined {
    const session = this.sessions.get(sessionKey(sessionRef));
    return session?.cards.some((card) => !this.isResolved(sessionRef, card))
      ? MCP_SEND_BLOCKED_MESSAGE
      : undefined;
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

  async run(sessionRef: SessionRef, name: string, action: McpCardAction): Promise<void> {
    const row = this.openRow(sessionRef, name);
    if (!row) return;
    switch (action) {
      case "skip":
        row.skipped = true;
        this.host.publish(sessionRef);
        return;
      case "cancel-sign-in":
        this.host.cancelSignIn(sessionRef.workspaceId, name);
        return;
      case "sign-in":
        await this.startSignIn(sessionRef, row);
        return;
      case "check-again":
        await this.checkAgain(sessionRef, row);
        return;
    }
  }

  /** The shared state of a folder changed: its threads' cards may read differently now. */
  statusChanged(status: McpWorkspaceStatus): void {
    for (const session of this.sessions.values()) {
      if (session.ref.workspaceId === status.workspaceId) this.host.publish(session.ref);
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
      if (!row) continue;
      if (session.ref.workspaceId !== result.workspaceId) folders.add(session.ref.workspaceId);
      this.reconnectInBackground(session.ref, row);
    }
    for (const workspaceId of folders) {
      this.host
        .refresh(workspaceId, "unless-recent")
        .catch((error: unknown) => console.error("[mcp] read after sign-in failed", error));
    }
  }

  private async startSignIn(sessionRef: SessionRef, row: RowRecord): Promise<void> {
    delete row.actionError;
    try {
      let server = this.serverStatus(sessionRef.workspaceId, row.name);
      if (!server) {
        await this.host.refresh(sessionRef.workspaceId, "unless-recent");
        server = this.serverStatus(sessionRef.workspaceId, row.name);
      }
      if (!server) throw new Error(`pi has not listed MCP server "${row.name}" yet. Try again.`);
      this.host.signIn(sessionRef.workspaceId, server.scope, row.name);
    } catch (error) {
      row.actionError = error instanceof Error ? error.message : String(error);
      this.host.publish(sessionRef);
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
    this.host.publish(sessionRef);
    let result: ReconnectResult;
    try {
      result = await this.reconnect(sessionRef, row.name);
    } finally {
      row.checking = false;
    }
    if (result.ok) row.reconnected = true;
    else row.actionError = result.message;
    this.host.publish(sessionRef);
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
      session = { ref: sessionRef, cards: [], reconnects: Promise.resolve() };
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
    const base = { name: row.name, kind: row.kind, canSignIn: true } as const;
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
    if (server?.state === "connected") return { ...base, state: "connected" };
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
    const signature = JSON.stringify([card.configLines, rows, resolved]);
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
        },
      };
    }
    return card.item.value;
  }
}
