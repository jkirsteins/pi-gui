export const STATE_PUSH_INTERVAL_MS = 50;

export type Push<S, C> =
  | { readonly kind: "full"; readonly seq: number; readonly state: S }
  | {
      readonly kind: "delta";
      readonly seq: number;
      readonly baseSeq: number;
      readonly delta: C;
      readonly state: S;
    };

export interface PushSchedulerOptions<S, C> {
  readonly send: (push: Push<S, C>) => void;
  readonly diff: (previous: S, next: S) => C | undefined;
  readonly intervalMs?: number;
  readonly now?: () => number;
  readonly setTimer?: (callback: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}

/** Batches states to at most one numbered push per interval: a full push first, then deltas. */
export class PushScheduler<S, C> {
  protected pending: S | undefined;
  protected lastSent: S | undefined;
  protected lastFullSeq = 0;
  private readonly sendPush: (push: Push<S, C>) => void;
  private readonly diff: (previous: S, next: S) => C | undefined;
  private readonly intervalMs: number;
  private readonly now: () => number;
  private readonly setTimer: (callback: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private lastSentAt = Number.NEGATIVE_INFINITY;
  private seq = 0;
  private needsFull = true;
  private timer: unknown;
  private timerActive = false;

  constructor(options: PushSchedulerOptions<S, C>) {
    this.sendPush = options.send;
    this.diff = options.diff;
    this.intervalMs = options.intervalMs ?? STATE_PUSH_INTERVAL_MS;
    // Monotonic: a wall clock set back would hold pushes until it catches up.
    this.now = options.now ?? (() => performance.now());
    this.setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as NodeJS.Timeout));
  }

  update(state: S): void {
    this.pending = state;
    this.schedule();
  }

  /** Sends what is pending now, ahead of the interval. */
  flushNow(): void {
    this.cancelTimer();
    this.flush();
  }

  requestFull(): void {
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

  protected schedule(): void {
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

  protected flush(): void {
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
      this.sendPush({ kind: "full", seq: this.seq, state: pending });
      return;
    }
    const delta = this.diff(previous, pending);
    this.lastSent = pending;
    if (!delta) {
      return;
    }
    this.lastSentAt = this.now();
    this.seq += 1;
    this.sendPush({ kind: "delta", seq: this.seq, baseSeq: this.seq - 1, delta, state: pending });
  }
}
