import type { TurnSlotSettings } from "../../contracts/desktop-state";

export interface LoadMonitorOptions {
  readonly readLoad: () => { loadAverage: number; cores: number };
  readonly now: () => number;
  readonly timers: {
    setInterval(callback: () => void, ms: number): unknown;
    clearInterval(handle: unknown): void;
  };
  /** Undefined means no automatic readings; the test hook feeds them. */
  readonly sampleEveryMs: number | undefined;
  readonly onChange: (high: boolean) => void;
}

/** Tracks whether the machine load per core is high, with a delay before it counts as normal again. */
export class LoadMonitor {
  private settings: TurnSlotSettings | undefined;
  private handle: unknown;
  private high = false;
  private belowResumeSince: number | undefined;

  constructor(private readonly options: LoadMonitorOptions) {}

  configure(settings: TurnSlotSettings): void {
    const previous = this.settings;
    this.settings = settings;
    if (
      previous &&
      (previous.resumeBelow !== settings.resumeBelow ||
        previous.pauseAbove !== settings.pauseAbove ||
        previous.resumeAfterSeconds !== settings.resumeAfterSeconds)
    ) {
      this.belowResumeSince = undefined;
    }
    if (!settings.loadPauseEnabled) {
      if (this.handle !== undefined) {
        this.options.timers.clearInterval(this.handle);
        this.handle = undefined;
      }
      this.belowResumeSince = undefined;
      this.setHigh(false);
      return;
    }
    if (this.options.sampleEveryMs !== undefined && this.handle === undefined) {
      this.handle = this.options.timers.setInterval(
        () => this.sample(),
        this.options.sampleEveryMs,
      );
      this.sample();
    }
  }

  sample(): void {
    const { loadAverage, cores } = this.options.readLoad();
    this.feed(loadAverage / Math.max(1, cores), this.options.now());
  }

  feed(perCore: number, atMs: number): void {
    const settings = this.settings;
    if (!settings?.loadPauseEnabled) {
      return;
    }
    this.belowResumeSince =
      perCore < settings.resumeBelow ? (this.belowResumeSince ?? atMs) : undefined;
    if (perCore >= settings.pauseAbove) {
      this.setHigh(true);
    } else if (
      this.high &&
      this.belowResumeSince !== undefined &&
      atMs - this.belowResumeSince >= settings.resumeAfterSeconds * 1000
    ) {
      this.setHigh(false);
    }
  }

  private setHigh(high: boolean): void {
    if (this.high !== high) {
      this.high = high;
      this.options.onChange(high);
    }
  }
}
