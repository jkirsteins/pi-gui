import { sessionKey } from "@pi-gui/session-driver";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppStore } from "../application/app-store";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { splitQuestionTitle } from "../../contracts/question-dialogs";
import { waitingThreadCount } from "../remote/phone-badge";
import { notificationTarget } from "../../contracts/workflow-cards";

// An extension that throws on a frequent event repeats the same error notice; notify once per window.
export const REPEATED_NOTICE_WINDOW_MS = 30_000;

export interface ThreadNotification {
  readonly target: SessionRef;
  readonly title: string;
  readonly body: string;
}

/** What the phone push carries: the thread id, the desktop notification's text and the badge count. */
export interface PhonePush {
  readonly thread: string;
  readonly title: string;
  readonly body: string;
  /** The number of threads waiting for the user, for the phone's app icon badge. */
  readonly badge: number;
}

export interface ThreadNotifierOptions {
  readonly store: Pick<DesktopAppStore, "subscribeToSessionEvents">;
  /** Ids of sessions that must never notify (the lifecycle plugin's silence). */
  readonly isMuted: (sessionId: string) => boolean;
  /** Whether the user is looking at the thread now (focused window, selected thread). */
  readonly isActivelyViewed: (state: DesktopAppState, target: SessionRef) => boolean;
  readonly showOnDesktop: (notification: ThreadNotification) => Promise<void>;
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
      if (!pick) return;
      const shown = this.options.showOnDesktop(pick);
      try {
        this.options.pushToPhone({
          thread: sessionKey(pick.target),
          title: pick.title,
          body: pick.body,
          badge: waitingThreadCount(state),
        });
      } catch (error) {
        console.error("[thread-notifier] pushToPhone failed", error);
      }
      void shown.catch((error: unknown) => {
        console.error("[thread-notifier] showOnDesktop failed", error);
      });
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

    if (event.type === "hostUiRequest" && requiresAttention(event)) {
      if (!this.claimNoticeNotification(event, state)) {
        return undefined;
      }
      return { target, title: titleForSession(state, target), body: hostUiBody(event) };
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
    if (event.type !== "runFailed" && event.type !== "hostUiRequest") {
      return false;
    }
    const preferences = state.notificationPreferences;
    if (event.type === "runFailed" && preferences && !preferences.backgroundFailure) {
      return false;
    }
    if (event.type === "hostUiRequest" && preferences && !preferences.attentionNeeded) {
      return false;
    }
    return !this.options.isActivelyViewed(state, target);
  }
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
