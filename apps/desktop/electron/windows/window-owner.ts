import { BrowserWindow, type WebContents } from "electron";
import { isCrashPageUrl } from "./renderer-crash-recovery";
import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import type {
  AppView,
  DesktopAppState,
  DesktopAppViewState,
  SelectedTranscriptRecord,
  SessionExtensionUiUpdate,
} from "../../contracts/desktop-state";
import { selectedTranscriptPatch } from "../../contracts/desktop-state";
import { desktopIpc } from "../../contracts/ipc";
import { SerializedActionQueue, type ActionQueueHooks } from "./action-queue";
import { section } from "../diagnostics/lag-probe-active";
import { StatePushScheduler } from "./state-push-scheduler";

interface WindowViewState {
  readonly selectedWorkspaceId: string;
  readonly selectedSessionId: string;
  readonly activeView: AppView;
  readonly selectedRunId: string;
  readonly selectedStartId: string;
  readonly sidebarCollapsed: boolean;
}

export interface WindowStateOwner {
  snapshot(): DesktopAppState;
  applyView(view: DesktopAppViewState): DesktopAppState;
  projectStateForView(
    view: DesktopAppViewState,
    viewerRendererId: number | undefined,
    state: DesktopAppState,
    previousView?: DesktopAppViewState,
  ): DesktopAppState;
  getState(): Promise<DesktopAppState>;
  getStateForView(
    view: DesktopAppViewState,
    viewerRendererId: number | undefined,
  ): Promise<DesktopAppState>;
  getSelectedTranscriptForView(view: DesktopAppViewState): Promise<SelectedTranscriptRecord | null>;
  subscribe(listener: (state: DesktopAppState) => void): () => void;
  subscribeToSelectedTranscript(listener: () => void): () => void;
  subscribeToExtensionUi(listener: (update: SessionExtensionUiUpdate) => void): () => void;
  emit(): void;
  handleWindowActivation(): void;
}

export interface WindowOwnerOptions {
  readonly onActiveWindowChanged?: (window: BrowserWindow | null) => void;
  readonly onWindowClosed?: (window: BrowserWindow) => void;
}

export interface WindowActionOptions {
  readonly forceActiveWindow?: boolean;
}

function viewFromState(state: DesktopAppState): WindowViewState {
  return {
    selectedWorkspaceId: state.selectedWorkspaceId,
    selectedSessionId: state.selectedSessionId,
    activeView: state.activeView,
    selectedRunId: state.selectedRunId,
    selectedStartId: state.selectedStartId,
    sidebarCollapsed: state.sidebarCollapsed,
  };
}

const NO_ORCHESTRATION_CHILDREN: DesktopAppState["orchestrationChildren"] = [];

// Full child records carry every child thread's transcript and the window never
// reads them, so pushes drop them. The window draws the tree from childThreadLinks,
// which every push and every getState() reply carries.
export function withoutChildRecords(state: DesktopAppState): DesktopAppState {
  return state.orchestrationChildren.length === 0
    ? state
    : { ...state, orchestrationChildren: NO_ORCHESTRATION_CHILDREN };
}

function canPublishToWindow(window: BrowserWindow): boolean {
  return (
    !window.isDestroyed() && !window.webContents.isDestroyed() && !window.webContents.isCrashed()
  );
}

export class WindowOwner {
  private readonly lastPublishedTranscript = new Map<number, SelectedTranscriptRecord | null>();
  private readonly schedulers = new Map<number, StatePushScheduler>();
  private readonly windows = new Set<BrowserWindow>();
  private readonly windowIds = new WeakMap<BrowserWindow, number>();
  private readonly views = new Map<number, WindowViewState>();
  private readonly stopPublishingState = new Map<number, () => void>();
  private readonly stopPublishingTranscript = new Map<number, () => void>();
  private readonly stopPublishingExtensionUi = new Map<number, () => void>();
  private readonly stopTrackingActivation = new Map<number, () => void>();
  private readonly actionQueue = new SerializedActionQueue();
  private activeWindow: BrowserWindow | null = null;
  private activeActionWebContentsId: number | undefined;
  private readonly selectionLanes = new Map<number, Promise<unknown>>();
  private deferredActivationWebContentsId: number | undefined;
  private composerDraftPersistOriginWebContentsId: number | undefined;

  constructor(
    private readonly stateOwner: WindowStateOwner,
    private readonly options: WindowOwnerOptions = {},
  ) {}

  private nextRendererId = 1;
  private readonly rendererIds = new Map<number, number>();

  /** One id per loaded page: a reload or a renderer crash gives the next request a new one. */
  rendererIdFor(webContentsId: number): number {
    let id = this.rendererIds.get(webContentsId);
    if (id === undefined) {
      id = this.nextRendererId++;
      this.rendererIds.set(webContentsId, id);
    }
    return id;
  }

  rendererId(contents: WebContents): number {
    return this.rendererIdFor(contents.id);
  }

  add(window: BrowserWindow, sourceView?: DesktopAppViewState): void {
    const webContentsId = window.webContents.id;
    this.windows.add(window);
    this.windowIds.set(window, webContentsId);
    this.views.set(webContentsId, this.resolveView(sourceView));
    this.schedulers.set(
      webContentsId,
      new StatePushScheduler({
        send: (push) => {
          if (canPublishToWindow(window)) {
            section("state.push", () => window.webContents.send(desktopIpc.stateChanged, push));
          }
        },
      }),
    );
    this.setActiveWindow(window);
    this.attachStatePublisher(window);
    this.attachActivationTracking(window);
  }

  remove(window: BrowserWindow): void {
    const webContentsId = this.windowIds.get(window);
    if (webContentsId === undefined) {
      return;
    }
    this.stopPublishingState.get(webContentsId)?.();
    this.stopPublishingState.delete(webContentsId);
    this.stopPublishingTranscript.get(webContentsId)?.();
    this.stopPublishingTranscript.delete(webContentsId);
    this.stopPublishingExtensionUi.get(webContentsId)?.();
    this.stopPublishingExtensionUi.delete(webContentsId);
    this.stopTrackingActivation.get(webContentsId)?.();
    this.stopTrackingActivation.delete(webContentsId);
    this.windows.delete(window);
    this.windowIds.delete(window);
    this.views.delete(webContentsId);
    this.lastPublishedTranscript.delete(webContentsId);
    this.schedulers.get(webContentsId)?.dispose();
    this.schedulers.delete(webContentsId);

    if (this.activeWindow === window) {
      this.activeWindow = [...this.windows].find((candidate) => !candidate.isDestroyed()) ?? null;
      if (this.activeWindow) {
        this.setActiveWindow(this.activeWindow);
        this.applyViewToStateOwner(this.activeWindow.webContents.id);
      } else {
        this.options.onActiveWindowChanged?.(null);
      }
    }
    this.options.onWindowClosed?.(window);
  }

  allWindows(): readonly BrowserWindow[] {
    return [...this.windows];
  }

  size(): number {
    return this.windows.size;
  }

  active(): BrowserWindow | null {
    return this.activeWindow && canPublishToWindow(this.activeWindow) ? this.activeWindow : null;
  }

  foreground(): BrowserWindow | null {
    const focusedWindow = BrowserWindow.getFocusedWindow();
    if (
      focusedWindow &&
      this.views.has(focusedWindow.webContents.id) &&
      canPublishToWindow(focusedWindow)
    ) {
      return focusedWindow;
    }
    if (this.activeWindow && canPublishToWindow(this.activeWindow)) {
      return this.activeWindow;
    }
    return [...this.windows].find(canPublishToWindow) ?? null;
  }

  foregroundView(): DesktopAppViewState | undefined {
    const window = this.foreground();
    return window ? this.viewForWindow(window) : undefined;
  }

  resolveDialogWindow(parentWindow?: BrowserWindow | null): BrowserWindow | undefined {
    if (parentWindow && canPublishToWindow(parentWindow)) {
      return parentWindow;
    }
    return this.active() ?? undefined;
  }

  windowForSender(sender: WebContents): BrowserWindow {
    const window = BrowserWindow.fromWebContents(sender);
    if (!window || !this.windows.has(window) || !canPublishToWindow(window)) {
      throw new Error("IPC sender is not an active app window");
    }
    return window;
  }

  viewForSender(sender: WebContents): DesktopAppViewState {
    const window = this.windowForSender(sender);
    return this.viewForWindow(window);
  }

  viewForWindow(window: BrowserWindow): DesktopAppViewState {
    return this.views.get(window.webContents.id) ?? viewFromState(this.stateOwner.snapshot());
  }

  targetForSender(sender: WebContents): SessionRef | undefined {
    const view = this.viewForSender(sender);
    return view.selectedWorkspaceId && view.selectedSessionId
      ? { workspaceId: view.selectedWorkspaceId, sessionId: view.selectedSessionId }
      : undefined;
  }

  async stateForWindow(window?: BrowserWindow | null): Promise<DesktopAppState> {
    if (window && canPublishToWindow(window)) {
      return withoutChildRecords(
        await this.stateOwner.getStateForView(
          this.viewForWindow(window),
          this.rendererIdFor(window.webContents.id),
        ),
      );
    }
    return withoutChildRecords(await this.stateOwner.getState());
  }

  isSessionVisibleInAnotherWindow(sessionRef: SessionRef): boolean {
    for (const window of this.windows) {
      if (!canPublishToWindow(window) || window.isMinimized() || !window.isVisible()) {
        continue;
      }
      const webContentsId = window.webContents.id;
      if (webContentsId === this.activeActionWebContentsId) {
        continue;
      }
      const view = this.views.get(webContentsId);
      if (
        view?.activeView === "threads" &&
        view.selectedWorkspaceId === sessionRef.workspaceId &&
        view.selectedSessionId === sessionRef.sessionId
      ) {
        return true;
      }
    }
    return false;
  }

  /** Keys (`sessionKey`) of the threads selected in an open, visible window's thread view. */
  visibleSelectedThreads(): ReadonlySet<string> {
    const keys = new Set<string>();
    for (const window of this.windows) {
      if (!canPublishToWindow(window) || window.isMinimized() || !window.isVisible()) {
        continue;
      }
      const view = this.views.get(window.webContents.id);
      if (view?.activeView === "threads" && view.selectedWorkspaceId && view.selectedSessionId) {
        keys.add(
          sessionKey({ workspaceId: view.selectedWorkspaceId, sessionId: view.selectedSessionId }),
        );
      }
    }
    return keys;
  }

  /** Windows whose view shows the starting thread. */
  windowsShowingThreadStart(startId: string): BrowserWindow[] {
    return [...this.windows].filter((window) => {
      const view = this.views.get(window.webContents.id);
      return (
        canPublishToWindow(window) &&
        view?.activeView === "thread-start" &&
        view.selectedStartId === startId
      );
    });
  }

  windowShowingSession(sessionRef: SessionRef): BrowserWindow | null {
    for (const window of this.windows) {
      const view = this.views.get(window.webContents.id);
      if (
        canPublishToWindow(window) &&
        view?.activeView === "threads" &&
        view.selectedWorkspaceId === sessionRef.workspaceId &&
        view.selectedSessionId === sessionRef.sessionId
      ) {
        return window;
      }
    }
    return null;
  }

  activate(window: BrowserWindow): void {
    if (!this.windows.has(window) || window.isDestroyed()) {
      return;
    }
    if (this.activeActionWebContentsId !== undefined) {
      this.deferredActivationWebContentsId = window.webContents.id;
      return;
    }
    this.applyActivation(window);
  }

  async runStateAction(
    window: BrowserWindow | null | undefined,
    action: () => Promise<DesktopAppState>,
    options: WindowActionOptions = {},
  ): Promise<DesktopAppState> {
    let context!: ReturnType<WindowOwner["beginAction"]>;
    return this.enqueueAction(
      async () => {
        context = this.beginAction(window, options);
        try {
          const state = await action();
          if (!context.window || context.webContentsId === undefined) {
            return state;
          }
          return this.finishStateAction(context.window, state);
        } finally {
          this.endAction(context.webContentsId, context.previousActionWebContentsId);
        }
      },
      this.pauseHooks(
        () => context,
        (next) => {
          context = next;
        },
        window,
        options,
      ),
    );
  }

  async runStateResultAction<T extends { readonly state: DesktopAppState }>(
    window: BrowserWindow | null | undefined,
    action: () => Promise<T>,
    options: WindowActionOptions = {},
  ): Promise<T> {
    let context!: ReturnType<WindowOwner["beginAction"]>;
    return this.enqueueAction(
      async () => {
        context = this.beginAction(window, options);
        try {
          const result = await action();
          if (!context.window || context.webContentsId === undefined) {
            return result;
          }
          const state = this.finishStateAction(context.window, result.state);
          return { ...result, state };
        } finally {
          this.endAction(context.webContentsId, context.previousActionWebContentsId);
        }
      },
      this.pauseHooks(
        () => context,
        (next) => {
          context = next;
        },
        window,
        options,
      ),
    );
  }

  async runUnscopedStateAction(
    window: BrowserWindow | null | undefined,
    action: () => Promise<DesktopAppState>,
  ): Promise<DesktopAppState> {
    const state = await action();
    if (!window || !canPublishToWindow(window)) {
      return state;
    }
    return this.projectAndRemember(window.webContents.id, state);
  }

  async runImmediateStateAction(
    window: BrowserWindow | null | undefined,
    action: () => Promise<DesktopAppState>,
  ): Promise<DesktopAppState> {
    const state = await action();
    if (!window || !canPublishToWindow(window)) {
      return state;
    }
    const projected = section("state.push", () => {
      const next = this.projectAndRemember(window.webContents.id, state);
      this.schedulers.get(window.webContents.id)?.update(next);
      return next;
    });
    this.publishTranscriptSoon(window);
    return projected;
  }

  /**
   * Runs a thread selection and applies the window's view from its answer. Selections of one window
   * run one at a time in click order. While the window's own action holds the queue, the selection
   * runs outside it and never changes which window counts as running an action; otherwise it takes
   * the queue, because the store's selection is shared by all windows.
   */
  async runSelectionAction(
    window: BrowserWindow | null | undefined,
    action: () => Promise<DesktopAppState>,
  ): Promise<DesktopAppState> {
    if (!window || window.isDestroyed()) {
      return action();
    }
    const id = window.webContents.id;
    const previous = this.selectionLanes.get(id) ?? Promise.resolve();
    const turn = previous.catch(() => undefined).then(() => this.runSelectionTurn(window, action));
    this.selectionLanes.set(id, turn);
    try {
      return await turn;
    } finally {
      if (this.selectionLanes.get(id) === turn) {
        this.selectionLanes.delete(id);
      }
    }
  }

  private async runSelectionTurn(
    window: BrowserWindow,
    action: () => Promise<DesktopAppState>,
  ): Promise<DesktopAppState> {
    // Out of the queue only while the window's own action holds it (a slow slash command);
    // otherwise through the queue, so no other window's action runs during the selection.
    if (this.activeActionWebContentsId !== window.webContents.id) {
      return this.runStateAction(window, action);
    }
    const state = await action();
    if (window.isDestroyed() || !canPublishToWindow(window)) {
      return state;
    }
    return this.finishStateAction(window, state);
  }

  async withComposerDraftPersistOrigin<T>(
    sender: WebContents,
    action: () => Promise<T>,
  ): Promise<T> {
    const previousOrigin = this.composerDraftPersistOriginWebContentsId;
    this.composerDraftPersistOriginWebContentsId = this.windowForSender(sender).webContents.id;
    try {
      return await action();
    } finally {
      this.composerDraftPersistOriginWebContentsId = previousOrigin;
    }
  }

  private resolveView(sourceView?: DesktopAppViewState): WindowViewState {
    const state = this.stateOwner.snapshot();
    return viewFromState(
      this.stateOwner.projectStateForView(
        { ...viewFromState(state), ...sourceView },
        undefined,
        state,
      ),
    );
  }

  private projectState(
    webContentsId: number,
    state: DesktopAppState = this.stateOwner.snapshot(),
    view: WindowViewState = this.views.get(webContentsId) ?? viewFromState(state),
    previousView: WindowViewState | undefined = this.views.get(webContentsId),
  ): DesktopAppState {
    const projected = this.stateOwner.projectStateForView(
      view,
      this.rendererIdFor(webContentsId),
      state,
      previousView,
    );
    if (
      projected.composerDraftSyncSource === "persist" &&
      this.composerDraftPersistOriginWebContentsId !== undefined &&
      webContentsId !== this.composerDraftPersistOriginWebContentsId
    ) {
      return withoutChildRecords({ ...projected, composerDraftSyncSource: "remote-persist" });
    }
    return withoutChildRecords(projected);
  }

  private projectAndRemember(webContentsId: number, state: DesktopAppState): DesktopAppState {
    const projected = this.projectState(webContentsId, state);
    this.views.set(webContentsId, viewFromState(projected));
    return projected;
  }

  private publishState(
    window: BrowserWindow,
    state: DesktopAppState = this.stateOwner.snapshot(),
  ): void {
    section("state.push", () => this.pushState(window, state));
  }

  private pushState(window: BrowserWindow, state: DesktopAppState): void {
    if (!canPublishToWindow(window)) {
      return;
    }
    const webContentsId = window.webContents.id;
    const view =
      webContentsId === this.activeActionWebContentsId
        ? viewFromState(state)
        : (this.views.get(webContentsId) ?? viewFromState(state));
    const projected = this.projectState(webContentsId, state, view);
    this.views.set(webContentsId, viewFromState(projected));
    this.schedulers.get(webContentsId)?.update(projected);
  }

  private async publishTranscript(window: BrowserWindow): Promise<void> {
    if (!canPublishToWindow(window)) {
      return;
    }
    const webContentsId = window.webContents.id;
    const view = this.viewForWindow(window);
    // The window drops its transcript when it gets a state for another thread, so the next
    // push for a thread must be a full one, even when that thread's transcript did not change.
    const sent = this.lastPublishedTranscript.get(webContentsId);
    if (
      sent &&
      (sent.workspaceId !== view.selectedWorkspaceId || sent.sessionId !== view.selectedSessionId)
    ) {
      this.lastPublishedTranscript.delete(webContentsId);
    }
    const payload = await this.stateOwner.getSelectedTranscriptForView(view);
    if (!canPublishToWindow(window)) {
      return;
    }
    // Transcript arrays are replaced on writes, so identity detects changes
    // without serializing unchanged transcripts for unrelated session events.
    // Check it before projecting state, which clones the whole app state.
    const previous = this.lastPublishedTranscript.get(webContentsId);
    if (payload) {
      if (
        previous &&
        previous.workspaceId === payload.workspaceId &&
        previous.sessionId === payload.sessionId &&
        previous.transcript === payload.transcript &&
        previous.schemaInfo === payload.schemaInfo
      ) {
        return;
      }
    } else if (previous === null) {
      return;
    }
    const projected = this.projectState(webContentsId);
    if (payload) {
      if (
        projected.selectedWorkspaceId !== payload.workspaceId ||
        projected.selectedSessionId !== payload.sessionId
      ) {
        return;
      }
    } else if (projected.selectedSessionId) {
      return;
    }
    this.lastPublishedTranscript.set(webContentsId, payload);
    section("transcript.push", () => {
      const patch = previous && payload ? selectedTranscriptPatch(previous, payload) : undefined;
      if (patch && patch.deleteCount === 0 && patch.rows.length === 0) {
        return;
      }
      window.webContents.send(desktopIpc.selectedTranscriptChanged, patch ?? payload);
    });
  }

  // The window could not apply a patch (it reloaded or missed one), so send it the whole transcript.
  resendSelectedTranscript(sender: WebContents): void {
    const window = BrowserWindow.fromWebContents(sender);
    if (!window || !this.windows.has(window)) {
      return;
    }
    this.lastPublishedTranscript.delete(window.webContents.id);
    this.publishTranscriptSoon(window);
  }

  // The window could not apply a change (it reloaded or missed a push), so send it a full state.
  resendState(sender: WebContents, afterSeq: number): void {
    const window = BrowserWindow.fromWebContents(sender);
    if (!window || !this.windows.has(window)) {
      return;
    }
    this.schedulers.get(window.webContents.id)?.requestFull(afterSeq);
    this.publishState(window);
  }

  private publishTranscriptSoon(window: BrowserWindow): void {
    void this.publishTranscript(window).catch((error: unknown) => {
      console.error("[window-owner] failed to publish selected transcript", error);
    });
  }

  private setActiveWindow(window: BrowserWindow): void {
    if (window.isDestroyed()) {
      return;
    }
    this.activeWindow = window;
    this.options.onActiveWindowChanged?.(window);
  }

  private applyViewToStateOwner(webContentsId: number): void {
    const view = this.views.get(webContentsId) ?? viewFromState(this.stateOwner.snapshot());
    this.stateOwner.applyView(view);
  }

  private applyActivation(window: BrowserWindow): void {
    this.setActiveWindow(window);
    this.applyViewToStateOwner(window.webContents.id);
    this.stateOwner.handleWindowActivation();
    this.views.set(window.webContents.id, viewFromState(this.stateOwner.snapshot()));
  }

  private applyDeferredActivation(): boolean {
    const webContentsId = this.deferredActivationWebContentsId;
    this.deferredActivationWebContentsId = undefined;
    if (webContentsId === undefined) {
      return false;
    }
    const window = [...this.windows].find(
      (candidate) => !candidate.isDestroyed() && candidate.webContents.id === webContentsId,
    );
    if (!window || !canPublishToWindow(window)) {
      return false;
    }
    this.applyActivation(window);
    return true;
  }

  private restoreForegroundUnlessSender(senderWebContentsId: number | undefined): void {
    const foregroundWindow = this.foreground();
    if (!foregroundWindow || foregroundWindow.webContents.id === senderWebContentsId) {
      return;
    }
    this.applyViewToStateOwner(foregroundWindow.webContents.id);
    this.stateOwner.emit();
  }

  private enqueueAction<T>(action: () => Promise<T>, hooks: ActionQueueHooks): Promise<T> {
    return this.actionQueue.run(action, hooks);
  }

  private pauseHooks(
    current: () => ReturnType<WindowOwner["beginAction"]>,
    set: (context: ReturnType<WindowOwner["beginAction"]>) => void,
    window: BrowserWindow | null | undefined,
    options: WindowActionOptions,
  ): ActionQueueHooks {
    return {
      onPause: () => {
        const context = current();
        this.endAction(context.webContentsId, context.previousActionWebContentsId);
      },
      onResume: () => set(this.beginAction(window, options)),
    };
  }

  private beginAction(window: BrowserWindow | null | undefined, options: WindowActionOptions) {
    const liveWindow = window && !window.isDestroyed() ? window : undefined;
    const webContentsId = liveWindow?.webContents.id;
    const foregroundWindow = this.foreground();
    const senderIsForeground = Boolean(
      liveWindow && foregroundWindow?.webContents.id === liveWindow.webContents.id,
    );
    const windowIsFocused =
      Boolean(liveWindow?.isFocused()) || senderIsForeground || options.forceActiveWindow === true;
    if (liveWindow && webContentsId !== undefined) {
      if (windowIsFocused) {
        this.setActiveWindow(liveWindow);
      }
      this.applyViewToStateOwner(webContentsId);
    }
    const previousActionWebContentsId = this.activeActionWebContentsId;
    this.activeActionWebContentsId = webContentsId;
    return { window: liveWindow, webContentsId, previousActionWebContentsId };
  }

  private finishStateAction(window: BrowserWindow, state: DesktopAppState): DesktopAppState {
    const webContentsId = window.webContents.id;
    const previousView = this.views.get(webContentsId);
    const projected = this.projectState(webContentsId, state, viewFromState(state), previousView);
    this.views.set(webContentsId, viewFromState(projected));
    this.publishState(window, projected);
    this.publishTranscriptSoon(window);
    return projected;
  }

  private endAction(
    senderWebContentsId: number | undefined,
    previousActionWebContentsId: number | undefined,
  ): void {
    this.activeActionWebContentsId = previousActionWebContentsId;
    if (!this.applyDeferredActivation()) {
      this.restoreForegroundUnlessSender(senderWebContentsId);
    }
  }

  private attachStatePublisher(window: BrowserWindow): void {
    const webContentsId = window.webContents.id;
    const startPublishing = () => {
      this.lastPublishedTranscript.delete(webContentsId);
      this.stopPublishingState.get(webContentsId)?.();
      this.stopPublishingTranscript.get(webContentsId)?.();
      this.stopPublishingExtensionUi.get(webContentsId)?.();
      this.stopPublishingExtensionUi.set(
        webContentsId,
        this.stateOwner.subscribeToExtensionUi((update) => {
          if (canPublishToWindow(window)) {
            window.webContents.send(desktopIpc.extensionUiChanged, update);
            this.schedulers.get(webContentsId)?.foldExtensionUi(update);
          }
        }),
      );
      this.stopPublishingState.set(
        webContentsId,
        this.stateOwner.subscribe((state) => {
          this.publishState(window, state);
          this.publishTranscriptSoon(window);
        }),
      );
      this.stopPublishingTranscript.set(
        webContentsId,
        this.stateOwner.subscribeToSelectedTranscript(() => this.publishTranscriptSoon(window)),
      );
    };
    const stopPublishing = () => {
      this.stopPublishingState.get(webContentsId)?.();
      this.stopPublishingState.delete(webContentsId);
      this.stopPublishingTranscript.get(webContentsId)?.();
      this.stopPublishingTranscript.delete(webContentsId);
      this.stopPublishingExtensionUi.get(webContentsId)?.();
      this.stopPublishingExtensionUi.delete(webContentsId);
    };

    startPublishing();
    let recovering = false;
    window.webContents.on("did-start-navigation", (_event, _url, isInPlace, isMainFrame) => {
      if (isMainFrame && !isInPlace) this.rendererIds.delete(webContentsId);
    });
    window.webContents.on("render-process-gone", () => {
      this.rendererIds.delete(webContentsId);
      recovering = true;
      stopPublishing();
      this.schedulers.get(webContentsId)?.reset();
    });
    window.webContents.on("did-finish-load", () => {
      if (!recovering || isCrashPageUrl(window.webContents.getURL())) {
        return;
      }
      recovering = false;
      this.schedulers.get(webContentsId)?.reset();
      startPublishing();
      this.publishState(window);
      this.publishTranscriptSoon(window);
    });
  }

  private attachActivationTracking(window: BrowserWindow): void {
    const webContentsId = window.webContents.id;
    this.stopTrackingActivation.get(webContentsId)?.();
    const handleActivation = () => this.activate(window);
    const notifyFocused = () => {
      if (!window.isDestroyed()) window.webContents.send(desktopIpc.windowFocused);
    };
    const stop = () => {
      window.off("focus", notifyFocused);
      window.off("focus", handleActivation);
      window.off("show", handleActivation);
      window.off("restore", handleActivation);
    };
    window.on("focus", handleActivation);
    window.on("focus", notifyFocused);
    window.on("show", handleActivation);
    window.on("restore", handleActivation);
    this.stopTrackingActivation.set(webContentsId, stop);
  }
}
