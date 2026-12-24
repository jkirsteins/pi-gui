import type { TurnSlotSettings } from "../../contracts/desktop-state";
import { formatFreeSpace } from "../../contracts/disk-space";

export type DiskLevel = "normal" | "low" | "critical";
export const GB = 1_000_000_000;
export const DISK_MARGIN_BYTES = 2 * GB;

export interface DiskReading {
  readonly level: DiskLevel;
  readonly freeBytes: number | undefined;
}

export interface DiskMonitorOptions {
  readonly paths: () => readonly string[];
  /** Bytes available to the user, or a rejection when the folder cannot be read. */
  readonly freeBytes: (path: string) => Promise<number>;
  readonly timers: {
    setInterval(callback: () => void, ms: number): unknown;
    clearInterval(handle: unknown): void;
  };
  /** Undefined means no automatic readings; the test hook feeds them. */
  readonly sampleEveryMs: number | undefined;
  readonly onChange: (reading: DiskReading) => void;
}

/** Tracks the lowest free space of the folders pi-gui uses, as a level with a 2 GB margin. */
export class DiskMonitor {
  private settings: TurnSlotSettings | undefined;
  private handle: unknown;
  private current: DiskLevel = "normal";
  private free: number | undefined;
  private inFlight: Promise<void> | undefined;

  constructor(private readonly options: DiskMonitorOptions) {}

  level(): DiskLevel {
    return this.current;
  }

  freeBytes(): number | undefined {
    return this.free;
  }

  configure(settings: TurnSlotSettings): void {
    this.settings = settings;
    if (!settings.diskPauseEnabled) {
      if (this.handle !== undefined) {
        this.options.timers.clearInterval(this.handle);
        this.handle = undefined;
      }
      if (this.current !== "normal") {
        this.current = "normal";
        this.free = undefined;
        this.options.onChange({ level: "normal", freeBytes: undefined });
      }
      return;
    }
    if (this.options.sampleEveryMs !== undefined && this.handle === undefined) {
      this.handle = this.options.timers.setInterval(() => {
        this.sample().catch(() => undefined);
      }, this.options.sampleEveryMs);
      this.sample().catch(() => undefined);
    }
  }

  /** A sample that starts while one is in flight shares it. */
  sample(): Promise<void> {
    this.inFlight ??= this.read().finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  private async read(): Promise<void> {
    const results = await Promise.allSettled(
      [...this.options.paths()].map((path) => this.options.freeBytes(path)),
    );
    const values = results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : [],
    );
    if (values.length > 0) {
      this.feed(Math.min(...values));
    }
  }

  feed(freeBytes: number): void {
    const settings = this.settings;
    if (!settings?.diskPauseEnabled) {
      return;
    }
    const low = settings.diskLowGb * GB;
    const critical = settings.diskCriticalGb * GB;
    const previous = this.current;
    let next: DiskLevel;
    if (previous === "normal") {
      next = freeBytes < critical ? "critical" : freeBytes < low ? "low" : "normal";
    } else if (previous === "low") {
      next =
        freeBytes < critical ? "critical" : freeBytes >= low + DISK_MARGIN_BYTES ? "normal" : "low";
    } else if (freeBytes >= critical + DISK_MARGIN_BYTES) {
      next = freeBytes >= low + DISK_MARGIN_BYTES ? "normal" : "low";
    } else {
      next = "critical";
    }
    const previousFree = this.free;
    this.current = next;
    this.free = freeBytes;
    const shown = (bytes: number | undefined) =>
      bytes === undefined ? undefined : formatFreeSpace(bytes);
    if (next !== previous || (next !== "normal" && shown(freeBytes) !== shown(previousFree))) {
      this.options.onChange({ level: next, freeBytes });
    }
  }
}
