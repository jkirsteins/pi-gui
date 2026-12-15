import {
  LAG_PROBE_BLOCK_THRESHOLD_MS,
  LAG_PROBE_FLUSH_MS,
  LAG_PROBE_FORMAT_VERSION,
  LAG_PROBE_LOAD_MS,
  LAG_PROBE_MAX_BLOCK_BYTES,
  LAG_PROBE_MAX_SECTIONS_PER_BLOCK,
  LAG_PROBE_SUMMARY_MS,
  LAG_PROBE_TICK_MS,
  decodeRendererBatch,
  makeLoadSample,
  type LagBlockRecord,
  type LagBlockSection,
  type LagLoadSample,
  type LagMilestoneName,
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
  "appVersion" | "electronVersion" | "platform" | "cores" | "pid" | "processStartAt"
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

const NOOP = () => undefined;
const utf8Bytes = (text: string) => new TextEncoder().encode(text).length;
const LOAD_HISTORY = 800;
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
  private previousEntries: SectionEntry[] = [];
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
  private gcSeen = false;
  private gc = { count: 0, total: 0, max: 0 };
  private latestLoad: LagLoadSample = EMPTY_LOAD;
  private readonly loadHistory: { at: number; busy: boolean }[] = [];
  private sectionCostNs = 0;
  private started = false;
  private readonly milestones = new Set<LagMilestoneName>();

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

  /**
   * Records a span measured elsewhere. Spans reported earlier that lie inside it are its children;
   * spans that only overlap it are siblings. Either way their time is not counted again here.
   */
  recordSpan(tag: string, start: number, end: number): void {
    if (!this.enabled) return;
    const covered: [number, number][] = [];
    for (const list of [this.previousEntries, this.entries])
      for (const entry of list) {
        if (!entry.top || entry.end <= start || entry.start >= end) continue;
        covered.push([Math.max(entry.start, start), Math.min(entry.end, end)]);
        if (entry.start >= start && entry.end <= end) entry.top = false;
      }
    covered.sort((a, b) => a[0] - b[0]);
    let nested = 0;
    let reach = start;
    for (const [from, to] of covered) {
      const lower = Math.max(from, reach);
      if (to > lower) nested += to - lower;
      reach = Math.max(reach, to);
    }
    this.record(tag, start, end, Math.max(0, end - start - nested));
  }

  /** Records one garbage collection pause as `gc:<kind>` and counts it in full in the summary. */
  gcPause(kind: string, start: number, end: number): void {
    if (!this.enabled) return;
    const duration = Math.max(0, end - start);
    this.gcSeen = true;
    this.gc.count++;
    this.gc.total += duration;
    if (duration > this.gc.max) this.gc.max = duration;
    this.recordSpan(`gc:${kind}`, start, end);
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
    const now = clock.now();
    if (cpu) this.setLoad(now, makeLoadSample(cpu.read()));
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
    if (startInfo) this.flush();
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
    this.previousEntries = [];
    this.sectionCalls = 0;
    return Math.max(1, Math.round((elapsed / CALIBRATION_CALLS) * 1e6));
  }

  /** The probe's own cost: every timer callback and observer callback runs through here. */
  measure(fn: () => void): void {
    if (this.enabled) this.timed(fn);
  }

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

  /** Records a startup milestone once per name; main only (it needs `processStartAt`). */
  milestone(
    name: LagMilestoneName,
    at: number = this.options.clock.now(),
    windowId?: number,
  ): void {
    const processStartAt = this.options.startInfo?.processStartAt;
    if (!this.enabled || !this.started || processStartAt === undefined) return;
    if (this.milestones.has(name)) return;
    this.milestones.add(name);
    this.push({
      type: "milestone",
      at,
      name,
      sinceProcessStart: round(at - processStartAt),
      ...(windowId === undefined ? {} : { windowId }),
    });
  }

  /** Starts a span named `tag`; call the result before the next `await`, as a span never crosses a tick. */
  beginSpan(tag: string): () => void {
    if (!this.enabled) return NOOP;
    const start = this.options.clock.now();
    return () => this.recordSpan(tag, start, this.options.clock.now());
  }

  private setLoad(at: number, sample: LagLoadSample): void {
    this.latestLoad = sample;
    this.loadHistory.push({ at, busy: sample.busy });
    if (this.loadHistory.length > LOAD_HISTORY) this.loadHistory.shift();
  }

  /** The busy flag of the latest load sample taken at or before `at`. */
  busyAt(at: number): boolean {
    for (let i = this.loadHistory.length - 1; i >= 0; i--) {
      const sample = this.loadHistory[i];
      if (sample && sample.at <= at) return sample.busy;
    }
    return this.loadHistory[0]?.busy ?? false;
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
    this.previousEntries = sections;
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
    const ranked = [...byTag]
      .sort((a, b) => b[1].self - a[1].self)
      .slice(0, LAG_PROBE_MAX_SECTIONS_PER_BLOCK);
    const top: LagBlockSection[] = ranked.map(([tag, slot]) => [tag, round(slot.self)]);
    this.push(
      fitBlockRecord({
        type: "block",
        at: now,
        process: this.options.process,
        delay: round(delay),
        sections: top,
        untagged: round(Math.max(0, delay - top.reduce((total, [, self]) => total + self, 0))),
        busy: this.latestLoad.busy,
        focused: isFocused ? isFocused() : false,
      }),
    );
  }

  private sampleLoad(): void {
    const cpu = this.options.cpu;
    if (!cpu) return;
    const at = this.options.clock.now();
    this.setLoad(at, makeLoadSample(cpu.read()));
    this.push({ type: "load", at, ...this.latestLoad });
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
      sectionCostNs: this.sectionCostNs,
      sectionCalls: this.sectionCalls,
      ...(this.gcSeen
        ? {
            gc: {
              count: this.gc.count,
              total: round(this.gc.total),
              max: round(this.gc.max),
            },
          }
        : {}),
    });
    this.gc = { count: 0, total: 0, max: 0 };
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
  emit(channel: string, ...args: unknown[]): boolean;
}

/**
 * Times every IPC handler as `ipc:<channel>`, and Electron's encode of each invoke reply as
 * `ipc.encode:<channel>`. `handle` listeners are wrapped (a channel has one
 * handler, removed by channel). `on`-style listeners are left alone: Electron dispatches them
 * through the emitter's `emit`, so timing `emit` covers `on`, `once`, `prependListener` and the
 * rest without changing how any listener is added, removed or called.
 */
export function wrapIpcRegistrar(registrar: IpcRegistrar, runner: LagSectionRunner): void {
  const handle = registrar.handle.bind(registrar);
  registrar.handle = (channel, listener) =>
    handle(channel, (...args: unknown[]) => {
      timeReply(args[0], `ipc.encode:${channel}`, runner);
      return runner.section(
        `ipc:${channel}`,
        () => Reflect.apply(listener, undefined, args) as unknown,
      );
    });
  timeEmitter(registrar, "ipc:", runner);
}

/** Times Electron's encode of this invoke's reply, which runs after the handler's promise settles. */
function timeReply(event: unknown, tag: string, runner: LagSectionRunner): void {
  const reply = (event as { _replyChannel?: { sendReply?: unknown } } | null)?._replyChannel;
  const sendReply = reply?.sendReply;
  if (!reply || typeof sendReply !== "function") return;
  reply.sendReply = (value: unknown) =>
    runner.section(tag, () => Reflect.apply(sendReply, reply, [value]) as unknown);
}

/** Replaces `emitter.emit` so each channel's listeners run as one section named `prefix + channel`. */
export function timeEmitter(
  emitter: { emit(channel: string, ...args: unknown[]): boolean },
  prefix: string,
  runner: LagSectionRunner,
): void {
  const emit = emitter.emit.bind(emitter);
  emitter.emit = (channel, ...args) =>
    typeof channel === "string"
      ? runner.section(`${prefix}${channel}`, () => emit(channel, ...args))
      : emit(channel, ...args);
}

/**
 * Returns the block record cut to LAG_PROBE_MAX_BLOCK_BYTES as it is written: smallest sections go
 * first, a last long tag is shortened, and time of removed sections is counted as untagged.
 * Call it on the final record, after every field is set.
 */
export function fitBlockRecord(record: LagBlockRecord): LagBlockRecord {
  const size = (block: LagBlockRecord) => utf8Bytes(JSON.stringify(block));
  const keptTotal = (sections: readonly LagBlockSection[]) =>
    sections.reduce((total, [, self]) => total + self, 0);
  let fitted = record;
  const withSections = (sections: LagBlockSection[]): LagBlockRecord => ({
    ...record,
    sections,
    untagged: round(Math.max(0, record.delay - keptTotal(sections))),
  });
  while (fitted.sections.length > 0 && size(fitted) > LAG_PROBE_MAX_BLOCK_BYTES) {
    const [only] = fitted.sections;
    if (fitted.sections.length === 1 && only && only[0].length > 1) {
      const excess = size(fitted) - LAG_PROBE_MAX_BLOCK_BYTES;
      fitted = withSections([[only[0].slice(0, Math.max(1, only[0].length - excess)), only[1]]]);
      if (size(fitted) > LAG_PROBE_MAX_BLOCK_BYTES) fitted = withSections([]);
    } else {
      fitted = withSections(fitted.sections.slice(0, -1));
    }
  }
  return fitted;
}

/** Validates a renderer batch and stores it; a block's busy flag is the machine's at the block's time. */
export function storeRendererBatch(probe: LagProbe, windowId: number, raw: unknown): void {
  const records = decodeRendererBatch(raw);
  if (!records) return;
  for (const record of records) {
    if (record.type === "milestone") {
      probe.milestone(record.name, record.at, windowId);
      continue;
    }
    probe.add(
      record.type === "block"
        ? fitBlockRecord({ ...record, windowId, busy: probe.busyAt(record.at) })
        : { ...record, windowId },
    );
  }
}
