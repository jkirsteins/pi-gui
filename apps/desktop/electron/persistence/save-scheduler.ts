export interface SchedulerClock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const systemClock: SchedulerClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

const DEBOUNCE_MS = 250;
const MAX_WAIT_MS = 1_000;

/** Coalesces save requests: 250 ms after the last request, at most 1 s after the first of a burst. */
export class SaveScheduler {
  private timer: unknown;
  private burstStartedAt: number | undefined;

  constructor(
    private readonly save: () => void,
    private readonly clock: SchedulerClock = systemClock,
  ) {}

  /** Saves 250 ms after the last request, and at most 1,000 ms after the first request of a burst. */
  request(): void {
    const now = this.clock.now();
    this.burstStartedAt ??= now;
    if (this.timer !== undefined) this.clock.clearTimeout(this.timer);
    const delay = Math.max(0, Math.min(DEBOUNCE_MS, this.burstStartedAt + MAX_WAIT_MS - now));
    this.timer = this.clock.setTimeout(() => {
      this.cancel();
      this.save();
    }, delay);
  }

  /** Drops a pending save and ends the burst. */
  cancel(): void {
    if (this.timer !== undefined) {
      this.clock.clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.burstStartedAt = undefined;
  }
}
