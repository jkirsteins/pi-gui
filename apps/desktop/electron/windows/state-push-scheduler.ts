import type { DesktopAppState, SessionExtensionUiUpdate } from "../../contracts/desktop-state";
import type { PiDesktopStatePush } from "../../contracts/ipc";
import { diffDesktopState } from "./state-delta";

export const STATE_PUSH_INTERVAL_MS = 50;

export interface StatePushSchedulerOptions {
  readonly send: (push: PiDesktopStatePush) => void;
  readonly intervalMs?: number;
  readonly now?: () => number;
  readonly setTimer?: (callback: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}

export class StatePushScheduler {
  private readonly send: (push: PiDesktopStatePush) => void;
  private readonly intervalMs: number;
  private readonly now: () => number;
  private readonly setTimer: (callback: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private pending: DesktopAppState | undefined;
  private lastSent: DesktopAppState | undefined;
  private lastSentAt = Number.NEGATIVE_INFINITY;
  private seq = 0;
  private lastFullSeq = 0;
  private needsFull = true;
  private uiRevision = Number.NEGATIVE_INFINITY;
  private timer: unknown;
  private timerActive = false;

  constructor(options: StatePushSchedulerOptions) {
    this.send = options.send;
    this.intervalMs = options.intervalMs ?? STATE_PUSH_INTERVAL_MS;
    // Monotonic: a wall clock set back would hold pushes until it catches up.
    this.now = options.now ?? (() => performance.now());
    this.setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as NodeJS.Timeout));
  }

  update(state: DesktopAppState): void {
    const newest = Math.max(
      this.pending?.revision ?? Number.NEGATIVE_INFINITY,
      this.lastSent?.revision ?? Number.NEGATIVE_INFINITY,
      this.uiRevision,
    );
    // A late action completion can carry an older state; the window would drop it.
    if (state.revision < newest) {
      return;
    }
    const pending = this.pending;
    // The window acts once on a new nonce, reading the source of the first push that carries it.
    if (
      pending &&
      state.composerDraftSyncNonce === pending.composerDraftSyncNonce &&
      state.composerDraftSyncNonce !== this.lastSent?.composerDraftSyncNonce &&
      state.composerDraftSyncSource !== pending.composerDraftSyncSource
    ) {
      this.pending = { ...state, composerDraftSyncSource: pending.composerDraftSyncSource };
    } else {
      this.pending = state;
    }
    this.schedule();
  }

  foldExtensionUi(update: SessionExtensionUiUpdate): void {
    this.uiRevision = Math.max(this.uiRevision, update.revision);
    const pending = this.pending;
    if (!pending) {
      return;
    }
    this.pending = {
      ...pending,
      sessionExtensionUiBySession: {
        ...pending.sessionExtensionUiBySession,
        [update.sessionKey]: update.ui,
      },
      revision: Math.max(pending.revision, update.revision),
    };
  }

  requestFull(afterSeq: number): void {
    if (this.lastFullSeq > afterSeq) {
      return;
    }
    this.needsFull = true;
  }

  reset(): void {
    this.cancelTimer();
    this.pending = undefined;
    this.needsFull = true;
  }

  dispose(): void {
    this.cancelTimer();
    this.pending = undefined;
  }

  private schedule(): void {
    if (this.timerActive) {
      return;
    }
    const wait = this.lastSentAt + this.intervalMs - this.now();
    if (wait <= 0) {
      this.flush();
      return;
    }
    this.timerActive = true;
    this.timer = this.setTimer(() => {
      this.timerActive = false;
      this.flush();
    }, wait);
  }

  private cancelTimer(): void {
    if (this.timerActive) {
      this.clearTimer(this.timer);
      this.timerActive = false;
    }
  }

  private flush(): void {
    const pending = this.pending;
    if (!pending) {
      return;
    }
    this.pending = undefined;
    const previous = this.lastSent;
    if (this.needsFull || !previous) {
      this.needsFull = false;
      this.lastSent = pending;
      this.lastSentAt = this.now();
      this.seq += 1;
      this.lastFullSeq = this.seq;
      this.send({ kind: "full", seq: this.seq, state: pending });
      return;
    }
    const delta = diffDesktopState(previous, pending);
    this.lastSent = pending;
    if (!delta) {
      return;
    }
    this.lastSentAt = this.now();
    this.seq += 1;
    this.send({ kind: "delta", seq: this.seq, baseSeq: this.seq - 1, delta });
  }
}
