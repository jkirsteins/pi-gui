import { sessionKey } from "@pi-gui/session-driver";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppStore } from "../application/app-store";
import type { DesktopAppState } from "../../contracts/desktop-state";
import type { WatchedWork } from "../orchestration/silence-watch";
import { limitStatusLines, type ProviderLimitStatus } from "../../contracts/limit-status";
import { splitQuestionTitle } from "../../contracts/question-dialogs";
import { workflowLeadOf } from "../../contracts/task-threads";
import { notificationTarget } from "../../contracts/workflow-cards";

// An extension that throws on a frequent event repeats the same error notice; notify once per window.
export const REPEATED_NOTICE_WINDOW_MS = 30_000;

export interface ThreadNotification {
  readonly target: SessionRef;
  readonly title: string;
  readonly body: string;
  readonly quick?: PhoneQuickAnswer;
}

/** The card a phone notification can answer: its owner thread, its request id and its options. */
export interface PhoneQuickAnswer {
  readonly thread: string;
  readonly card: string;
  readonly options: readonly string[];
}

/** A plan-limit notification; it names no thread. */
export interface LimitNotification {
  readonly provider: string;
  readonly title: string;
  readonly body: string;
}

/** A thread key always holds ":", so this matches no thread and a tap opens the thread list. */
export const LIMIT_PUSH_THREAD = "limits";

/** What the phone push carries: the thread id and the desktop notification's text. */
export interface PhonePush {
  readonly thread: string;
  readonly title: string;
  readonly body: string;
  readonly quick?: PhoneQuickAnswer;
}

export interface ThreadNotifierOptions {
  readonly store: Pick<DesktopAppStore, "subscribeToSessionEvents">;
  /** Ids of sessions that must never notify (the lifecycle plugin's silence). */
  readonly isMuted: (sessionId: string) => boolean;
  /** Whether the user is looking at the thread now (focused window, selected thread). */
  readonly isActivelyViewed: (state: DesktopAppState, target: SessionRef) => boolean;
  readonly showOnDesktop: (notification: ThreadNotification) => Promise<void>;
  readonly showLimitOnDesktop: (notification: LimitNotification) => Promise<void>;
  readonly pushToPhone: (push: PhonePush) => void;
  readonly now?: () => number;
}

type HostUiRequestEvent = Extract<SessionDriverEvent, { type: "hostUiRequest" }>;

/**
 * Decides which thread events notify. Each pick goes to the desktop notification and to the
 * paired phone, with the same target thread. Electron-free, so a unit test can drive it.
 */
export class ThreadNotifier {
  private readonly lastNoticeBySession = new Map<string, { notice: string; at: number }>();

  constructor(private readonly options: ThreadNotifierOptions) {}

  start(): () => void {
    return this.options.store.subscribeToSessionEvents((event, state) => {
      const pick = this.decide(event, state);
      if (pick) this.send(pick);
    });
  }

  /** A merge notice shows whatever the notification settings are; the text comes from its sender. */
  notifyMerge(target: SessionRef, body: string, state: DesktopAppState): void {
    if (this.options.isActivelyViewed(state, target) || this.options.isMuted(target.sessionId)) {
      return;
    }
    this.send({ target, title: titleForSession(state, target), body });
  }

  /** Names the thread the user can write in, since a workflow subtask's lead is muted. */
  notifyStalled(work: WatchedWork, silentMs: number, state: DesktopAppState): void {
    const target = work.recipient;
    if (
      this.options.isActivelyViewed(state, target) ||
      this.options.isMuted(target.sessionId) ||
      state.notificationPreferences?.backgroundFailure === false
    ) {
      return;
    }
    const minutes = Math.floor(silentMs / 60_000);
    const hours = Math.floor(minutes / 60);
    const silent = hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
    this.send({
      target,
      title: titleForSession(state, target),
      body: `Task stalled: ${work.label} has written nothing for ${silent}.`,
    });
  }

  /** Plan limits are the app's news, not a thread's: no thread mutes or hides them. */
  notifyProviderLimit(status: ProviderLimitStatus, state: DesktopAppState): void {
    const preferences = state.notificationPreferences;
    if (
      preferences &&
      !(status.kind === "refused" ? preferences.backgroundFailure : preferences.attentionNeeded)
    ) {
      return;
    }
    const line = limitStatusLines([status], (this.options.now ?? Date.now)())[0];
    if (!line) return;
    const { title, detail: body } = line;
    this.deliver(this.options.showLimitOnDesktop({ provider: status.provider, title, body }), {
      thread: LIMIT_PUSH_THREAD,
      title,
      body,
    });
  }

  private send(pick: ThreadNotification): void {
    this.deliver(this.options.showOnDesktop(pick), {
      thread: sessionKey(pick.target),
      title: pick.title,
      body: pick.body,
      ...(pick.quick ? { quick: pick.quick } : {}),
    });
  }

  private deliver(shown: Promise<void>, push: PhonePush): void {
    try {
      this.options.pushToPhone(push);
    } catch (error) {
      console.error("[thread-notifier] pushToPhone failed", error);
    }
    void shown.catch((error: unknown) => {
      console.error("[thread-notifier] showOnDesktop failed", error);
    });
  }

  private decide(
    event: SessionDriverEvent,
    state: DesktopAppState,
  ): ThreadNotification | undefined {
    if (event.type === "sessionClosed") {
      this.lastNoticeBySession.delete(sessionKey(event.sessionRef));
    }
    // A workflow subtask's card is drawn in its workflow thread, so that thread is the one named and opened.
    const target =
      event.type === "hostUiRequest"
        ? notificationTarget(state, event.sessionRef, event.request)
        : event.type === "mergeQueueEjected"
          ? ejectTarget(state, event.sessionRef)
          : event.sessionRef;
    if (!target) {
      return undefined;
    }
    if (this.options.isMuted(target.sessionId) || !this.shouldNotify(event, state, target)) {
      return undefined;
    }

    if (event.type === "runFailed") {
      if (event.limitProvider !== undefined) {
        return undefined;
      }
      return {
        target: event.sessionRef,
        title: titleForSession(state, event.sessionRef),
        body: event.error.message,
      };
    }

    if (event.type === "mergeQueueEjected") {
      return {
        target,
        title: titleForSession(state, target),
        body: `Fixing before merge: ${event.reason}`,
      };
    }

    if (event.type === "mcpWaitStarted") {
      return {
        target,
        title: titleForSession(state, target),
        body: mcpWaitBody(event.servers),
      };
    }

    if (event.type === "hostUiRequest" && requiresAttention(event)) {
      if (!this.claimNoticeNotification(event, state)) {
        return undefined;
      }
      const quick = phoneQuickAnswer(state, event.sessionRef, event.request.requestId);
      return {
        target,
        title: titleForSession(state, target),
        body: hostUiBody(event),
        ...(quick ? { quick } : {}),
      };
    }
    return undefined;
  }

  /** A notice never replaces a waiting dialog's notification, and a repeated notice notifies once. */
  private claimNoticeNotification(event: HostUiRequestEvent, state: DesktopAppState): boolean {
    if (event.request.kind !== "notify") {
      return true;
    }
    const key = sessionKey(event.sessionRef);
    if ((state.sessionExtensionUiBySession[key]?.pendingDialogs.length ?? 0) > 0) {
      return false;
    }
    const now = (this.options.now ?? Date.now)();
    const notice = `${event.request.level ?? "info"}:${event.request.message}`;
    const last = this.lastNoticeBySession.get(key);
    if (last?.notice === notice && now - last.at < REPEATED_NOTICE_WINDOW_MS) {
      return false;
    }
    this.lastNoticeBySession.set(key, { notice, at: now });
    return true;
  }

  private shouldNotify(
    event: SessionDriverEvent,
    state: DesktopAppState,
    target: SessionRef,
  ): boolean {
    if (
      event.type !== "runFailed" &&
      event.type !== "hostUiRequest" &&
      event.type !== "mergeQueueEjected" &&
      event.type !== "mcpWaitStarted"
    ) {
      return false;
    }
    const preferences = state.notificationPreferences;
    if (
      (event.type === "runFailed" || event.type === "mergeQueueEjected") &&
      preferences &&
      !preferences.backgroundFailure
    ) {
      return false;
    }
    const alwaysNotify =
      event.type === "hostUiRequest" &&
      event.request.kind === "select" &&
      event.request.alwaysNotify === true;
    if (
      (event.type === "hostUiRequest" || event.type === "mcpWaitStarted") &&
      !alwaysNotify &&
      preferences &&
      !preferences.attentionNeeded
    ) {
      return false;
    }
    return !this.options.isActivelyViewed(state, target);
  }
}

function mcpWaitBody(servers: readonly string[]): string {
  const names = servers.map((server) => `"${server}"`);
  const last = names.pop();
  return names.length > 0
    ? `Waiting for MCP servers ${names.join(", ")} and ${last}`
    : `Waiting for MCP server ${last}`;
}

/** A workflow subtask's lead is drawn in its workflow thread, so that thread is the one named. */
function ejectTarget(state: DesktopAppState, ref: SessionRef): SessionRef {
  const lead = workflowLeadOf(state.workflows, ref);
  return lead
    ? { workspaceId: lead.workflow.workspaceId, sessionId: lead.workflow.sessionId }
    : ref;
}

function phoneQuickAnswer(
  state: DesktopAppState,
  owner: SessionRef,
  requestId: string,
): PhoneQuickAnswer | undefined {
  const dialog = state.sessionExtensionUiBySession[sessionKey(owner)]?.pendingDialogs.find(
    (entry) => entry.requestId === requestId,
  );
  const options = dialog && phoneOptions(dialog);
  return options ? { thread: sessionKey(owner), card: requestId, options } : undefined;
}

/** An empty list means the card has too many options for buttons; the phone offers to open it. */
function phoneOptions(dialog: {
  readonly kind: string;
  readonly options?: readonly string[];
}): readonly string[] | undefined {
  if (dialog.kind === "confirm") return ["Confirm", "Decline"];
  if (dialog.kind !== "select" || !dialog.options?.length) return undefined;
  return dialog.options.length <= 4 ? [...dialog.options] : [];
}

function titleForSession(state: DesktopAppState, sessionRef: SessionRef): string {
  const workspace = state.workspaces.find((entry) => entry.id === sessionRef.workspaceId);
  return (
    workspace?.sessions.find((entry) => entry.id === sessionRef.sessionId)?.title ?? "pi session"
  );
}

export function requiresAttention(event: HostUiRequestEvent): boolean {
  // Info notices stay in-app so chatty extensions don't spam the OS.
  return (
    event.request.kind === "confirm" ||
    event.request.kind === "input" ||
    event.request.kind === "select" ||
    (event.request.kind === "notify" &&
      (event.request.level === "warning" || event.request.level === "error"))
  );
}

export function hostUiBody(event: HostUiRequestEvent): string {
  if (event.request.kind === "notify") {
    return `${event.request.level === "error" ? "Error" : "Warning"}: ${event.request.message}`;
  }
  if (
    event.request.kind === "confirm" ||
    event.request.kind === "input" ||
    event.request.kind === "select"
  ) {
    return splitQuestionTitle(event.request.title).heading;
  }
  return "Needs your input";
}
