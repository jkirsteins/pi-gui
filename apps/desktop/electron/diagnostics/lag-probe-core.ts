import {
  LAG_PROBE_BLOCK_THRESHOLD_MS,
  LAG_PROBE_FLUSH_MS,
  LAG_PROBE_FORMAT_VERSION,
  LAG_PROBE_LOAD_MS,
  LAG_PROBE_MAX_BLOCK_BYTES,
  LAG_PROBE_MAX_SECTIONS_PER_BLOCK,
  LAG_PROBE_SUMMARY_MS,
  LAG_PROBE_TICK_MS,
  makeLoadSample,
  type LagBlockSection,
  type LagLoadSample,
  type LagProbeProcess,
  type LagRecord,
  type LagSectionTotals,
  type LagStartRecord,
} from "./lag-probe-format";

export interface LagProbeClock {
  /** Epoch milliseconds, shared by main and renderer records. */
  now(): number;
}

export interface LagProbeTimers {
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export interface LagProbeSink {
  write(records: readonly LagRecord[]): void;
  /** Used once at shutdown; falls back to `write`. */
  writeSync?(records: readonly LagRecord[]): void;
}

export interface LagProbeCpu {
  read(): {
    readonly load1: number;
    readonly cores: number;
    readonly machineCpuPct: number;
    readonly appCpuPct: number;
  };
}

export interface LagProbeIntervals {
  readonly tickMs: number;
  readonly flushMs: number;
  readonly summaryMs: number;
  readonly loadMs: number;
}

export interface LagLoopDelay {
  readonly p50: number;
  readonly p99: number;
  readonly max: number;
}

export type LagStartInfo = Pick<
  LagStartRecord,
  "appVersion" | "electronVersion" | "platform" | "cores" | "pid"
>;

export interface LagProbeOptions {
  readonly enabled: boolean;
  readonly process: LagProbeProcess;
  readonly clock: LagProbeClock;
  readonly timers: LagProbeTimers;
  readonly sink: LagProbeSink;
  readonly cpu?: LagProbeCpu;
  readonly intervals?: Partial<LagProbeIntervals>;
  /** A tick later than this is never a block (a sleeping machine has no suspend event in a renderer). */
  readonly ignoreDelayOverMs?: number;
  readonly isFocused?: () => boolean;
  /** Overrides the loop delay taken from this probe's own ticks (main uses Node's histogram). */
  readonly loopDelay?: () => LagLoopDelay | undefined;
  /** When set, `start()` writes a start record with these fields. */
  readonly startInfo?: LagStartInfo;
}

export interface LagSectionRunner {
  section<T>(tag: string, fn: () => T): T;
}

interface SectionEntry {
  readonly tag: string;
  readonly start: number;
  readonly end: number;
  readonly self: number;
  top: boolean;
}

interface Frame {
  child: number;
}

const BLOCK_RECORD_BASE_BYTES = 200;
const SECTION_TUPLE_BYTES = 16;
const MAX_ENTRIES = 20_000;
const MAX_PENDING_RECORDS = 5_000;
const CALIBRATION_CALLS = 10_000;
const EMPTY_LOAD: LagLoadSample = makeLoadSample({
  load1: 0,
  cores: 1,
  machineCpuPct: 0,
  appCpuPct: 0,
});

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
}

const round = (value: number) => Math.round(value * 100) / 100;

export class LagProbe implements LagSectionRunner {
  private readonly enabled: boolean;
  private readonly options: LagProbeOptions;
  private readonly intervals: LagProbeIntervals;
  private readonly stack: Frame[] = [];
  private entries: SectionEntry[] = [];
  private readonly totals = new Map<string, { calls: number; total: number; max: number }>();
  private pending: LagRecord[] = [];
  private readonly tickDelays: number[] = [];
  private handles: unknown[] = [];
  private lastTick = 0;
  private lastSummary = 0;
  private paused = false;
  private skipNextTick = false;
  private sectionCalls = 0;
  private ownMs = 0;
  private latestLoad: LagLoadSample = EMPTY_LOAD;
  private sectionCostNs = 0;
  private started = false;

  constructor(options: LagProbeOptions) {
    this.options = options;
    this.enabled = options.enabled;
    this.intervals = {
      tickMs: options.intervals?.tickMs ?? LAG_PROBE_TICK_MS,
      flushMs: options.intervals?.flushMs ?? LAG_PROBE_FLUSH_MS,
      summaryMs: options.intervals?.summaryMs ?? LAG_PROBE_SUMMARY_MS,
      loadMs: options.intervals?.loadMs ?? LAG_PROBE_LOAD_MS,
    };
  }

  section<T>(tag: string, fn: () => T): T {
    if (!this.enabled) return fn();
    const clock = this.options.clock;
    const frame: Frame = { child: 0 };
    this.stack.push(frame);
    const start = clock.now();
    try {
      return fn();
    } finally {
      const end = clock.now();
      this.stack.pop();
      const duration = end - start;
      const parent = this.stack[this.stack.length - 1];
      if (parent) parent.child += duration;
      this.record(tag, start, end, Math.max(0, duration - frame.child));
    }
  }

  /** Records a span measured elsewhere; spans reported earlier inside it count as nested. */
  recordSpan(tag: string, start: number, end: number): void {
    if (!this.enabled) return;
    let nested = 0;
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const entry = this.entries[i];
      if (!entry || entry.end < start) break;
      if (entry.top && entry.start >= start) {
        entry.top = false;
        nested += entry.end - entry.start;
      }
    }
    this.record(tag, start, end, Math.max(0, end - start - nested));
  }

  private record(tag: string, start: number, end: number, self: number): void {
    this.sectionCalls++;
    const total = this.totals.get(tag);
    if (total) {
      total.calls++;
      total.total += self;
      if (self > total.max) total.max = self;
    } else {
      this.totals.set(tag, { calls: 1, total: self, max: self });
    }
    if (this.entries.length < MAX_ENTRIES) this.entries.push({ tag, start, end, self, top: true });
  }

  start(): void {
    if (!this.enabled || this.started) return;
    this.started = true;
    const { clock, timers, cpu, startInfo } = this.options;
    this.sectionCostNs = this.calibrate();
    if (cpu) this.latestLoad = makeLoadSample(cpu.read());
    const now = clock.now();
    this.lastTick = now;
    this.lastSummary = now;
    if (startInfo) {
      this.push({
        type: "start",
        at: now,
        formatVersion: LAG_PROBE_FORMAT_VERSION,
        ...startInfo,
        tickMs: this.intervals.tickMs,
        blockThresholdMs: LAG_PROBE_BLOCK_THRESHOLD_MS,
        flushMs: this.intervals.flushMs,
        summaryMs: this.intervals.summaryMs,
        loadMs: this.intervals.loadMs,
        sectionCostNs: this.sectionCostNs,
        load: this.latestLoad,
      });
    }
    this.handles.push(
      timers.setInterval(() => this.timed(() => this.tick()), this.intervals.tickMs),
      timers.setInterval(() => this.timed(() => this.flush()), this.intervals.flushMs),
      timers.setInterval(() => this.timed(() => this.summarize()), this.intervals.summaryMs),
    );
    if (cpu) {
      this.handles.push(
        timers.setInterval(() => this.timed(() => this.sampleLoad()), this.intervals.loadMs),
      );
    }
  }

  private calibrate(): number {
    const clock = this.options.clock;
    const noop = () => undefined;
    const began = clock.now();
    for (let i = 0; i < CALIBRATION_CALLS; i++) this.section("probe.calibrate", noop);
    const elapsed = clock.now() - began;
    this.totals.clear();
    this.entries = [];
    this.sectionCalls = 0;
    return Math.max(1, Math.round((elapsed / CALIBRATION_CALLS) * 1e6));
  }

  /** The probe's own cost: every timer callback runs through here. */
  private timed(fn: () => void): void {
    const began = this.options.clock.now();
    try {
      fn();
    } finally {
      this.ownMs += this.options.clock.now() - began;
    }
  }

  private push(record: LagRecord): void {
    this.pending.push(record);
    if (this.pending.length > MAX_PENDING_RECORDS)
      this.pending.splice(0, this.pending.length - MAX_PENDING_RECORDS);
  }

  /** Adds a record made by an observer (slow frames, slow interactions). */
  add(record: LagRecord): void {
    if (this.enabled && this.started) this.push(record);
  }

  currentBusy(): boolean {
    return this.latestLoad.busy;
  }

  /** While paused, ticks make no blocks; the first tick after pausing ends is ignored too. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) this.skipNextTick = true;
  }

  suspend(): void {
    if (!this.enabled || !this.started) return;
    this.push({ type: "suspend", at: this.options.clock.now() });
    this.setPaused(true);
  }

  resume(): void {
    if (!this.enabled || !this.started) return;
    this.push({ type: "resume", at: this.options.clock.now() });
    this.setPaused(false);
  }

  private tick(): void {
    const { clock, ignoreDelayOverMs, isFocused } = this.options;
    const now = clock.now();
    const windowStart = this.lastTick;
    const delay = now - (windowStart + this.intervals.tickMs);
    this.lastTick = now;
    const sections = this.entries;
    this.entries = [];
    if (this.paused || this.skipNextTick) {
      this.skipNextTick = false;
      return;
    }
    if (ignoreDelayOverMs !== undefined && delay > ignoreDelayOverMs) return;
    this.tickDelays.push(Math.max(0, delay));
    if (delay < LAG_PROBE_BLOCK_THRESHOLD_MS) return;
    const byTag = new Map<string, { self: number }>();
    for (const entry of sections) {
      const start = Math.max(entry.start, windowStart);
      const end = Math.min(entry.end, now);
      const duration = entry.end - entry.start;
      if (end <= start || duration <= 0) continue;
      const self = entry.self * ((end - start) / duration);
      const slot = byTag.get(entry.tag);
      if (slot) slot.self += self;
      else byTag.set(entry.tag, { self });
    }
    const ranked = [...byTag].sort((a, b) => b[1].self - a[1].self);
    const top: LagBlockSection[] = [];
    let bytes = BLOCK_RECORD_BASE_BYTES;
    let kept = 0;
    for (const [tag, slot] of ranked) {
      bytes += tag.length + SECTION_TUPLE_BYTES;
      if (top.length >= LAG_PROBE_MAX_SECTIONS_PER_BLOCK || bytes > LAG_PROBE_MAX_BLOCK_BYTES)
        break;
      top.push([tag, round(slot.self)]);
      kept += slot.self;
    }
    this.push({
      type: "block",
      at: now,
      process: this.options.process,
      delay: round(delay),
      sections: top,
      untagged: round(Math.max(0, delay - kept)),
      busy: this.latestLoad.busy,
      focused: isFocused ? isFocused() : false,
    });
  }

  private sampleLoad(): void {
    const cpu = this.options.cpu;
    if (!cpu) return;
    this.latestLoad = makeLoadSample(cpu.read());
    this.push({ type: "load", at: this.options.clock.now(), ...this.latestLoad });
  }

  private summarize(): void {
    const now = this.options.clock.now();
    const sections: Record<string, LagSectionTotals> = {};
    for (const [tag, slot] of this.totals) {
      sections[tag] = { calls: slot.calls, total: round(slot.total), max: round(slot.max) };
    }
    const sorted = [...this.tickDelays].sort((a, b) => a - b);
    const measured = this.options.loopDelay?.();
    this.push({
      type: "summary",
      at: now,
      process: this.options.process,
      intervalMs: round(now - this.lastSummary),
      sections,
      loopDelay: measured ?? {
        p50: round(percentile(sorted, 0.5)),
        p99: round(percentile(sorted, 0.99)),
        max: round(sorted[sorted.length - 1] ?? 0),
      },
      probeMs: round(this.ownMs),
      sectionCalls: this.sectionCalls,
    });
    this.totals.clear();
    this.tickDelays.length = 0;
    this.ownMs = 0;
    this.sectionCalls = 0;
    this.lastSummary = now;
  }

  private flush(): void {
    if (this.pending.length === 0) return;
    const records = this.pending;
    this.pending = [];
    this.section("probe.flush", () => this.options.sink.write(records));
  }

  /** Final summary, an `end` record (main only) and one synchronous write. */
  shutdown(): void {
    if (!this.enabled || !this.started) return;
    for (const handle of this.handles) this.options.timers.clearInterval(handle);
    this.handles = [];
    this.started = false;
    this.summarize();
    if (this.options.startInfo) this.push({ type: "end", at: this.options.clock.now() });
    const records = this.pending;
    this.pending = [];
    const sink = this.options.sink;
    (sink.writeSync ?? sink.write).call(sink, records);
  }
}

export function createLagProbe(options: LagProbeOptions): LagProbe {
  return new LagProbe(options);
}

/** Wraps every method of `target` in a section named `prefix + method`; the target keeps `this`. */
export function tagMethods<T extends object>(
  target: T,
  prefix: string,
  runner: LagSectionRunner,
): T {
  return new Proxy(target, {
    get(object, property) {
      const value: unknown = Reflect.get(object, property, object);
      if (typeof value !== "function" || typeof property !== "string") return value;
      return (...args: unknown[]) =>
        runner.section(prefix + property, () =>
          (value as (...a: unknown[]) => unknown).apply(object, args),
        );
    },
  });
}

/** Wraps the methods of each object-valued member as `prefix + member + "." + method`. */
export function tagMethodGroups<T extends object>(
  target: T,
  prefix: string,
  runner: LagSectionRunner,
): T {
  return new Proxy(target, {
    get(object, property) {
      const value: unknown = Reflect.get(object, property, object);
      if (typeof property !== "string") return value;
      if (typeof value === "function") return (value as Function).bind(object) as unknown;
      if (typeof value === "object" && value !== null) {
        return tagMethods(value, `${prefix}${property}.`, runner);
      }
      return value;
    },
  });
}

type IpcListener = (event: any, ...args: any[]) => unknown;

interface IpcRegistrar {
  handle(channel: string, listener: IpcListener): unknown;
  on(channel: string, listener: IpcListener): unknown;
}

/** Replaces `handle` and `on` so each handler runs in an `ipc:<channel>` section. */
export function wrapIpcRegistrar(registrar: IpcRegistrar, runner: LagSectionRunner): void {
  const handle = registrar.handle.bind(registrar);
  const on = registrar.on.bind(registrar);
  const timed =
    (channel: string, listener: IpcListener): IpcListener =>
    (...args: unknown[]) =>
      runner.section(`ipc:${channel}`, () => Reflect.apply(listener, undefined, args) as unknown);
  registrar.handle = (channel, listener) => handle(channel, timed(channel, listener));
  registrar.on = (channel, listener) => on(channel, timed(channel, listener));
}
