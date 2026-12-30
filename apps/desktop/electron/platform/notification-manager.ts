import { Notification, type BrowserWindow } from "electron";
import { appendFile, mkdir } from "node:fs/promises";
import { basename, dirname } from "node:path";
import type { DesktopAppStore } from "../application/app-store";
import type { NotificationPermissionService } from "./notification-permission";
import type { ThreadNotification } from "./thread-notifier";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { sessionKey } from "@pi-gui/session-driver";
import type { SessionRef } from "@pi-gui/session-driver";
import { getSelectedSession } from "../../contracts/desktop-state";
import { limitStatusLines, type ProviderLimitStatus } from "../../contracts/limit-status";
import { formatRunDuration, type ScriptRunRecord } from "../../contracts/project-runs";
import { isSessionActivelyViewed } from "../conversation/session-visibility";

export class NotificationManager {
  private readonly activeBySession = new Map<string, Electron.Notification>();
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
    // The thread notifier decides which session events notify; this only keeps the state fresh.
    const stopEvents = this.store.subscribeToSessionEvents((_event, state) => {
      this.latestState = state;
      void this.reevaluateOnboardingState().catch((error: unknown) => {
        console.error("[notification-manager] reevaluateOnboardingState failed", error);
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

  /** Shows a thread notification that the thread notifier picked. */
  async showThreadNotification(notification: ThreadNotification): Promise<void> {
    if (!Notification.isSupported()) {
      return;
    }
    await this.showNotification(notification.target, notification.title, notification.body);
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
}

function sameSessionRef(left: SessionRef | undefined, right: SessionRef | undefined): boolean {
  if (!left || !right) {
    return left === right;
  }
  return left.workspaceId === right.workspaceId && left.sessionId === right.sessionId;
}
