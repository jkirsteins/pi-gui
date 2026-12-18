import { Notification, type BrowserWindow } from "electron";
import { appendFile, mkdir } from "node:fs/promises";
import { basename, dirname } from "node:path";
import type { DesktopAppStore } from "../application/app-store";
import type { NotificationPermissionService } from "./notification-permission";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { sessionKey } from "@pi-gui/session-driver";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import { getSelectedSession } from "../../contracts/desktop-state";
import { limitStatusLines, type ProviderLimitStatus } from "../../contracts/limit-status";
import { formatRunDuration, type ScriptRunRecord } from "../../contracts/project-runs";
import { splitQuestionTitle } from "../../contracts/question-dialogs";
import { notificationTarget } from "../../contracts/workflow-cards";
import { isSessionActivelyViewed } from "../conversation/session-visibility";

// An extension that throws on a frequent event repeats the same error notice; notify once per window.
const REPEATED_NOTICE_WINDOW_MS = 30_000;

export class NotificationManager {
  private readonly activeBySession = new Map<string, Electron.Notification>();
  private readonly lastNoticeBySession = new Map<string, { notice: string; at: number }>();
  private latestState: DesktopAppState | undefined;
  private trackedWindow: BrowserWindow | null = null;
  private stopTrackingWindow: (() => void) | undefined;
  private lastActivelyViewedSession: SessionRef | undefined;
  private backgroundCandidateSessions: SessionRef[] = [];
  private permissionRequestPending = false;
  private readonly scriptRunNotifications = new Set<Promise<void>>();

  constructor(
    private readonly store: DesktopAppStore,
    private readonly getWindow: () => BrowserWindow | null,
    private readonly notificationPermissionService: NotificationPermissionService,
    private readonly selectSessionInWindow?: (sessionRef: SessionRef) => Promise<void>,
    /** Ids of sessions that must never notify. Filled by extensions, possibly before this manager exists. */
    private readonly silentSessionIds: ReadonlySet<string> = new Set(),
  ) {}

  /** Whether notifications for the thread are muted, as its extensions asked. */
  isMuted(sessionId: string): boolean {
    return this.silentSessionIds.has(sessionId);
  }

  start(): () => void {
    const stopState = this.store.subscribe((state) => {
      this.latestState = state;
      const selectedSession = getSelectedSession(state);
      const window = this.getWindow();
      if (
        selectedSession &&
        isSessionActivelyViewed(
          state,
          {
            workspaceId: state.selectedWorkspaceId,
            sessionId: state.selectedSessionId,
          },
          window,
        )
      ) {
        this.dismissForSession({
          workspaceId: state.selectedWorkspaceId,
          sessionId: state.selectedSessionId,
        });
      }
      void this.reevaluateOnboardingState().catch((error: unknown) => {
        console.error("[notification-manager] reevaluateOnboardingState failed", error);
      });
    });
    const stopEvents = this.store.subscribeToSessionEvents((event, state) => {
      this.latestState = state;
      void this.reevaluateOnboardingState().catch((error: unknown) => {
        console.error("[notification-manager] reevaluateOnboardingState failed", error);
      });
      void this.handleEvent(event).catch((error: unknown) => {
        console.error("[notification-manager] handleEvent failed", error);
      });
    });
    const stopLimits = this.store.subscribeToProviderLimitStarts((status) => {
      void this.notifyProviderLimit(status).catch((error: unknown) => {
        console.error("[notification-manager] notifyProviderLimit failed", error);
      });
    });
    const stopRunEnds = this.store.subscribeToScriptRunEnds((run) => {
      const projectName =
        this.latestState?.workspaces.find((workspace) => workspace.id === run.workspaceId)?.name ??
        basename(run.folderPath);
      const pending = this.notifyScriptRunEnded(run, projectName)
        .catch((error: unknown) => {
          console.error("[notification-manager] notifyScriptRunEnded failed", error);
        })
        .finally(() => this.scriptRunNotifications.delete(pending));
      this.scriptRunNotifications.add(pending);
    });
    return () => {
      stopState();
      stopEvents();
      stopLimits();
      stopRunEnds();
      this.trackWindow(null);
    };
  }

  trackWindow(window: BrowserWindow | null): void {
    if (window === this.trackedWindow) {
      return;
    }

    this.stopTrackingWindow?.();
    this.stopTrackingWindow = undefined;
    if (!window) {
      this.trackedWindow = null;
      this.lastActivelyViewedSession = undefined;
      this.backgroundCandidateSessions = [];
      return;
    }

    this.trackedWindow = window && !window.isDestroyed() ? window : null;
    if (!this.trackedWindow) {
      this.lastActivelyViewedSession = undefined;
      this.backgroundCandidateSessions = [];
      return;
    }

    const reevaluateVisibility = () => {
      void this.reevaluateOnboardingState(false).catch((error: unknown) => {
        console.error("[notification-manager] reevaluateOnboardingState failed", error);
      });
    };
    const clearTrackedWindow = () => {
      this.trackWindow(null);
    };

    this.trackedWindow.on("focus", reevaluateVisibility);
    this.trackedWindow.on("blur", reevaluateVisibility);
    this.trackedWindow.on("show", reevaluateVisibility);
    this.trackedWindow.on("hide", reevaluateVisibility);
    this.trackedWindow.on("minimize", reevaluateVisibility);
    this.trackedWindow.on("restore", reevaluateVisibility);
    this.trackedWindow.once("closed", clearTrackedWindow);
    this.stopTrackingWindow = () => {
      this.trackedWindow?.off("focus", reevaluateVisibility);
      this.trackedWindow?.off("blur", reevaluateVisibility);
      this.trackedWindow?.off("show", reevaluateVisibility);
      this.trackedWindow?.off("hide", reevaluateVisibility);
      this.trackedWindow?.off("minimize", reevaluateVisibility);
      this.trackedWindow?.off("restore", reevaluateVisibility);
      this.trackedWindow?.off("closed", clearTrackedWindow);
    };
    reevaluateVisibility();
  }

  private async handleEvent(event: SessionDriverEvent): Promise<void> {
    if (event.type === "sessionClosed") {
      this.lastNoticeBySession.delete(sessionKey(event.sessionRef));
    }
    if (!Notification.isSupported()) {
      return;
    }
    // A workflow lead's card is drawn in its workflow thread, so that thread is the one named and opened.
    const target =
      event.type === "hostUiRequest" && this.latestState
        ? notificationTarget(this.latestState, event.sessionRef, event.request)
        : event.sessionRef;
    if (!target) {
      return;
    }
    if (this.isMuted(target.sessionId) || !this.shouldNotify(event, target)) {
      return;
    }

    if (event.type === "runFailed") {
      if (this.store.isStoppedByLimit(event.sessionRef)) {
        return;
      }
      await this.showNotification(
        event.sessionRef,
        this.titleForSession(event.sessionRef),
        event.error.message,
      );
      return;
    }

    if (event.type === "hostUiRequest" && requiresAttention(event)) {
      if (!this.claimNoticeNotification(event)) {
        return;
      }
      await this.showNotification(target, this.titleForSession(target), hostUiBody(event));
    }
  }

  /** A notice never replaces a waiting dialog's notification, and a repeated notice notifies once. */
  private claimNoticeNotification(
    event: Extract<SessionDriverEvent, { type: "hostUiRequest" }>,
  ): boolean {
    if (event.request.kind !== "notify") {
      return true;
    }
    const key = sessionKey(event.sessionRef);
    if ((this.latestState?.sessionExtensionUiBySession[key]?.pendingDialogs.length ?? 0) > 0) {
      return false;
    }
    const now = Date.now();
    const notice = `${event.request.level ?? "info"}:${event.request.message}`;
    const last = this.lastNoticeBySession.get(key);
    if (last?.notice === notice && now - last.at < REPEATED_NOTICE_WINDOW_MS) {
      return false;
    }
    this.lastNoticeBySession.set(key, { notice, at: now });
    return true;
  }

  private shouldNotify(event: SessionDriverEvent, target: SessionRef = event.sessionRef): boolean {
    if (event.type !== "runFailed" && event.type !== "hostUiRequest") {
      return false;
    }

    const preferences = this.latestState?.notificationPreferences;
    if (event.type === "runFailed" && preferences && !preferences.backgroundFailure) {
      return false;
    }
    if (event.type === "hostUiRequest" && preferences && !preferences.attentionNeeded) {
      return false;
    }

    const window = this.getWindow();
    if (!window || window.isDestroyed()) {
      return true;
    }

    return !isSessionActivelyViewed(this.latestState, target, window);
  }

  private async reevaluateOnboardingState(syncWindow = true): Promise<void> {
    if (syncWindow && this.syncWindowTracking()) {
      return;
    }
    if (!Notification.isSupported()) {
      this.lastActivelyViewedSession = undefined;
      this.backgroundCandidateSessions = [];
      return;
    }

    const state = this.latestState;
    if (!state) {
      this.lastActivelyViewedSession = undefined;
      this.backgroundCandidateSessions = [];
      return;
    }

    const window = this.getWindow();
    const nextActivelyViewedSession = this.getActivelyViewedSession(state, window);
    const previousActivelyViewedSession = this.lastActivelyViewedSession;
    this.lastActivelyViewedSession = nextActivelyViewedSession;

    if (
      previousActivelyViewedSession &&
      !sameSessionRef(previousActivelyViewedSession, nextActivelyViewedSession)
    ) {
      this.enqueueBackgroundCandidate(previousActivelyViewedSession);
    }
    if (nextActivelyViewedSession) {
      this.backgroundCandidateSessions = this.backgroundCandidateSessions.filter(
        (candidateSessionRef) => !sameSessionRef(candidateSessionRef, nextActivelyViewedSession),
      );
    }

    await this.maybeRequestNotificationPermission(state, window);
  }

  private async maybeRequestNotificationPermission(
    state: DesktopAppState,
    window: BrowserWindow | null,
  ): Promise<void> {
    if (!this.notificationPreferencesEnabled(state)) {
      return;
    }

    this.backgroundCandidateSessions = this.backgroundCandidateSessions.filter(
      (candidateSessionRef) => {
        if (isSessionActivelyViewed(state, candidateSessionRef, window)) {
          return false;
        }
        return Boolean(this.sessionFromLatestState(candidateSessionRef));
      },
    );

    const nextRunnableCandidate = this.backgroundCandidateSessions.find((candidateSessionRef) => {
      const candidateSession = this.sessionFromLatestState(candidateSessionRef);
      return candidateSession?.status === "running";
    });
    if (!nextRunnableCandidate) {
      return;
    }

    if (this.permissionRequestPending) {
      return;
    }

    this.permissionRequestPending = true;
    try {
      await this.notificationPermissionService.ensurePermission();
    } finally {
      this.backgroundCandidateSessions = [];
      this.permissionRequestPending = false;
    }
  }

  private enqueueBackgroundCandidate(sessionRef: SessionRef): void {
    if (
      this.backgroundCandidateSessions.some((candidateSessionRef) =>
        sameSessionRef(candidateSessionRef, sessionRef),
      )
    ) {
      return;
    }
    this.backgroundCandidateSessions.push(sessionRef);
  }

  private async showNotification(
    sessionRef: SessionRef,
    title: string,
    body: string,
  ): Promise<void> {
    this.dismissForSession(sessionRef);
    await this.logNotification(sessionRef, title, body);
    if (process.env.PI_APP_TEST_MODE) {
      return;
    }
    const notification = new Notification({
      title,
      body,
      silent: false,
    });
    notification.on("click", () => {
      void this.openSession(sessionRef).catch((error: unknown) => {
        console.error("[notification-manager] openSession failed", error);
      });
    });
    notification.on("close", () => {
      this.activeBySession.delete(sessionKey(sessionRef));
    });
    this.activeBySession.set(sessionKey(sessionRef), notification);
    notification.show();
  }

  /** One notification when a provider's limit status starts; no thread is named or opened. */
  private async notifyProviderLimit(status: ProviderLimitStatus): Promise<void> {
    const preferences = this.latestState?.notificationPreferences;
    if (
      preferences &&
      !(status.kind === "refused" ? preferences.backgroundFailure : preferences.attentionNeeded)
    ) {
      return;
    }
    if (!Notification.isSupported()) {
      return;
    }
    const line = limitStatusLines([status], Date.now())[0];
    if (!line) {
      return;
    }
    await this.writeLogLine({ provider: status.provider, title: line.title, body: line.detail });
    if (process.env.PI_APP_TEST_MODE) {
      return;
    }
    const notification = new Notification({ title: line.title, body: line.detail, silent: false });
    notification.on("click", () => {
      const window = this.getWindow();
      if (!window || window.isDestroyed()) return;
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    });
    notification.show();
  }

  /** Resolves once every script run notification still being written is done. */
  async scriptRunNotificationsSettled(): Promise<void> {
    await Promise.all([...this.scriptRunNotifications]);
  }

  /** A script run that ended by itself: always shown, whatever the thread notification switches say. */
  async notifyScriptRunEnded(run: ScriptRunRecord, projectName: string): Promise<void> {
    const body =
      run.state === "succeeded"
        ? `${run.scriptName} succeeded in ${formatRunDuration(
            Date.parse(run.endedAt ?? run.startedAt) - Date.parse(run.startedAt),
          )}`
        : `${run.scriptName} failed (${run.signal ? run.signal : `exit ${run.exitCode ?? 1}`})`;
    await this.writeLogLine({ runId: run.id, title: projectName, body });
    if (process.env.PI_APP_TEST_MODE || !Notification.isSupported()) {
      return;
    }
    new Notification({ title: projectName, body, silent: false }).show();
  }

  private async logNotification(
    sessionRef: SessionRef,
    title: string,
    body: string,
  ): Promise<void> {
    await this.writeLogLine({ sessionRef, title, body });
  }

  private async writeLogLine(entry: object): Promise<void> {
    const logPath = process.env.PI_APP_NOTIFICATION_LOG_PATH?.trim();
    if (!logPath) {
      return;
    }

    await mkdir(dirname(logPath), { recursive: true });
    await appendFile(
      logPath,
      `${JSON.stringify({ ...entry, timestamp: new Date().toISOString() })}\n`,
      "utf8",
    );
  }

  private async openSession(sessionRef: SessionRef): Promise<void> {
    if (this.selectSessionInWindow) {
      await this.selectSessionInWindow(sessionRef);
    } else {
      await this.store.selectSession(sessionRef);
    }
    const window = this.getWindow();
    if (!window || window.isDestroyed()) {
      return;
    }
    if (window.isMinimized()) {
      window.restore();
    }
    window.show();
    window.focus();
    this.dismissForSession(sessionRef);
  }

  private dismissForSession(sessionRef: SessionRef): void {
    const key = sessionKey(sessionRef);
    const existing = this.activeBySession.get(key);
    existing?.close();
    this.activeBySession.delete(key);
  }

  private sessionFromLatestState(sessionRef: SessionRef) {
    const state = this.latestState;
    const workspace = state?.workspaces.find((entry) => entry.id === sessionRef.workspaceId);
    return workspace?.sessions.find((entry) => entry.id === sessionRef.sessionId);
  }

  private getActivelyViewedSession(
    state: DesktopAppState,
    window: BrowserWindow | null,
  ): SessionRef | undefined {
    const selectedSession = getSelectedSession(state);
    if (!selectedSession) {
      return undefined;
    }

    const sessionRef = {
      workspaceId: state.selectedWorkspaceId,
      sessionId: state.selectedSessionId,
    };
    return isSessionActivelyViewed(state, sessionRef, window) ? sessionRef : undefined;
  }

  private notificationPreferencesEnabled(state: DesktopAppState): boolean {
    const preferences = state.notificationPreferences;
    return preferences.backgroundFailure || preferences.attentionNeeded;
  }

  private syncWindowTracking(): boolean {
    const window = this.getWindow();
    if (window !== this.trackedWindow) {
      this.trackWindow(window);
      return true;
    }
    return false;
  }

  private titleForSession(sessionRef: SessionRef): string {
    return this.sessionFromLatestState(sessionRef)?.title ?? "pi session";
  }
}

function requiresAttention(event: Extract<SessionDriverEvent, { type: "hostUiRequest" }>): boolean {
  // Info notices stay in-app so chatty extensions don't spam the OS.
  return (
    event.request.kind === "confirm" ||
    event.request.kind === "input" ||
    event.request.kind === "select" ||
    (event.request.kind === "notify" &&
      (event.request.level === "warning" || event.request.level === "error"))
  );
}

function hostUiBody(event: Extract<SessionDriverEvent, { type: "hostUiRequest" }>): string {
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

function sameSessionRef(left: SessionRef | undefined, right: SessionRef | undefined): boolean {
  if (!left || !right) {
    return left === right;
  }
  return left.workspaceId === right.workspaceId && left.sessionId === right.sessionId;
}
