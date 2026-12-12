export const LAG_PROBE_FORMAT_VERSION = 1;
export const LAG_PROBE_TICK_MS = 50;
export const LAG_PROBE_BLOCK_THRESHOLD_MS = 50;
export const LAG_PROBE_FLUSH_MS = 5_000;
export const LAG_PROBE_LOAD_MS = 5_000;
export const LAG_PROBE_SUMMARY_MS = 30_000;
export const LAG_PROBE_MAX_SECTIONS_PER_BLOCK = 30;
export const LAG_PROBE_MAX_BLOCK_BYTES = 1024;
export const LAG_PROBE_BUSY_THRESHOLD_PCT = 50;
export const LAG_PROBE_KEEP_RECORDINGS = 20;
export const LAG_PROBE_SLOW_FRAME_MS = 50;
export const LAG_PROBE_SLOW_INTERACTION_MS = 100;
export const LAG_PROBE_OVERHEAD_BUDGET_PCT = 1;

export const LAG_MAIN_MILESTONES = [
  "app-ready",
  "store-ready",
  "window-created",
  "window-shown",
] as const;
export const LAG_RENDERER_MILESTONES = ["first-paint", "first-state", "first-transcript"] as const;
export type LagMainMilestone = (typeof LAG_MAIN_MILESTONES)[number];
export type LagRendererMilestone = (typeof LAG_RENDERER_MILESTONES)[number];
export type LagMilestoneName = LagMainMilestone | LagRendererMilestone;

export type LagProbeProcess = "main" | "renderer";

export interface LagSectionTotals {
  readonly calls: number;
  readonly total: number;
  readonly max: number;
}

/** `[tag, self time in ms]`; tuples keep a block record under LAG_PROBE_MAX_BLOCK_BYTES. */
export type LagBlockSection = readonly [tag: string, self: number];

export interface LagLoadSample {
  readonly load1: number;
  readonly cores: number;
  readonly machineCpuPct: number;
  readonly appCpuPct: number;
  readonly otherCpuPct: number;
  readonly busy: boolean;
}

interface RecordBase {
  readonly at: number;
  readonly windowId?: number;
}

export interface LagStartRecord extends RecordBase {
  readonly type: "start";
  readonly formatVersion: number;
  readonly appVersion: string;
  readonly electronVersion: string;
  readonly platform: string;
  readonly cores: number;
  readonly pid: number;
  /** OS start time of the main process; optional only so old recordings still type-check. */
  readonly processStartAt?: number;
  readonly tickMs: number;
  readonly blockThresholdMs: number;
  readonly flushMs: number;
  readonly summaryMs: number;
  readonly loadMs: number;
  readonly sectionCostNs: number;
  readonly load: LagLoadSample;
}

export interface LagMilestoneRecord extends RecordBase {
  readonly type: "milestone";
  readonly name: LagMilestoneName;
  /** Always set in a recording; a renderer batch leaves it out and main fills it in. */
  readonly sinceProcessStart?: number;
}

export interface LagBlockRecord extends RecordBase {
  readonly type: "block";
  readonly process: LagProbeProcess;
  readonly delay: number;
  readonly sections: readonly LagBlockSection[];
  readonly untagged: number;
  readonly busy: boolean;
  readonly focused: boolean;
}

export interface LagFrameRecord extends RecordBase {
  readonly type: "frame";
  readonly duration: number;
  readonly script: number;
  readonly styleLayout: number;
  readonly blocking: number;
}

export interface LagInteractionRecord extends RecordBase {
  readonly type: "interaction";
  readonly name: string;
  readonly target: string;
  readonly duration: number;
  readonly inputDelay: number;
  readonly processing: number;
}

export interface LagSummaryRecord extends RecordBase {
  readonly type: "summary";
  readonly process: LagProbeProcess;
  readonly intervalMs: number;
  readonly sections: Readonly<Record<string, LagSectionTotals>>;
  readonly loopDelay: { readonly p50: number; readonly p99: number; readonly max: number };
  readonly probeMs: number;
  readonly sectionCalls: number;
  /** This process's own measured cost of one section call. */
  readonly sectionCostNs?: number;
  /** Garbage collection pauses in this interval (ms); absent when none was seen. */
  readonly gc?: { readonly count: number; readonly total: number; readonly max: number };
}

export interface LagLoadRecord extends RecordBase, LagLoadSample {
  readonly type: "load";
}

export interface LagMarkerRecord extends RecordBase {
  readonly type: "suspend" | "resume" | "end";
}

export type LagRecord =
  | LagStartRecord
  | LagMilestoneRecord
  | LagBlockRecord
  | LagFrameRecord
  | LagInteractionRecord
  | LagSummaryRecord
  | LagLoadRecord
  | LagMarkerRecord;

export type LagRecordType = LagRecord["type"];

export function isBusy(otherCpuPct: number): boolean {
  return otherCpuPct > LAG_PROBE_BUSY_THRESHOLD_PCT;
}

export function makeLoadSample(reading: {
  readonly load1: number;
  readonly cores: number;
  readonly machineCpuPct: number;
  readonly appCpuPct: number;
}): LagLoadSample {
  const otherCpuPct = Math.max(0, reading.machineCpuPct - reading.appCpuPct);
  return { ...reading, otherCpuPct, busy: isBusy(otherCpuPct) };
}

const pad = (value: number) => String(value).padStart(2, "0");

export function recordingFileName(atMs: number, pid: number): string {
  const d = new Date(atMs);
  const stamp = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return `${stamp}T${pad(d.getUTCHours())}-${pad(d.getUTCMinutes())}-${pad(d.getUTCSeconds())}-${pid}.jsonl`;
}

const RECORDING_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d+\.jsonl$/;

export function isRecordingFileName(name: string): boolean {
  return RECORDING_NAME.test(name);
}

/** Names to delete so that at most `keep` recordings remain; other files are never listed. */
export function recordingsToPrune(names: readonly string[], keep: number): string[] {
  const own = names.filter(isRecordingFileName).sort();
  return own.slice(0, Math.max(0, own.length - keep));
}

const RENDERER_RECORD_TYPES: ReadonlySet<string> = new Set([
  "block",
  "frame",
  "interaction",
  "summary",
  "milestone",
]);
const MAX_BATCH_RECORDS = 1_000;
const MAX_SUMMARY_SECTIONS = 1_000;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSectionTotals(value: unknown): boolean {
  return (
    isPlainObject(value) &&
    Object.keys(value).length <= MAX_SUMMARY_SECTIONS &&
    Object.values(value).every(
      (entry) =>
        isPlainObject(entry) &&
        isFiniteNumber(entry.calls) &&
        isFiniteNumber(entry.total) &&
        isFiniteNumber(entry.max),
    )
  );
}

function isLoopDelay(value: unknown): boolean {
  return (
    isPlainObject(value) &&
    isFiniteNumber(value.p50) &&
    isFiniteNumber(value.p99) &&
    isFiniteNumber(value.max)
  );
}

function validRendererRecord(value: unknown): value is LagRecord {
  if (!isPlainObject(value) || typeof value.type !== "string") return false;
  if (!RENDERER_RECORD_TYPES.has(value.type) || !isFiniteNumber(value.at)) return false;
  switch (value.type) {
    case "block":
      return (
        value.process === "renderer" &&
        typeof value.focused === "boolean" &&
        isFiniteNumber(value.delay) &&
        Array.isArray(value.sections) &&
        value.sections.length <= 30 &&
        value.sections.every(
          (section) =>
            Array.isArray(section) &&
            section.length === 2 &&
            typeof section[0] === "string" &&
            isFiniteNumber(section[1]),
        ) &&
        isFiniteNumber(value.untagged)
      );
    case "milestone":
      return (
        typeof value.name === "string" &&
        (LAG_RENDERER_MILESTONES as readonly string[]).includes(value.name)
      );
    case "frame":
      return (
        isFiniteNumber(value.duration) &&
        isFiniteNumber(value.script) &&
        isFiniteNumber(value.styleLayout) &&
        isFiniteNumber(value.blocking)
      );
    case "interaction":
      return (
        typeof value.name === "string" &&
        typeof value.target === "string" &&
        isFiniteNumber(value.duration) &&
        isFiniteNumber(value.inputDelay) &&
        isFiniteNumber(value.processing)
      );
    case "summary":
      return (
        value.process === "renderer" &&
        isFiniteNumber(value.intervalMs) &&
        isSectionTotals(value.sections) &&
        isLoopDelay(value.loopDelay) &&
        (value.sectionCostNs === undefined || isFiniteNumber(value.sectionCostNs)) &&
        isFiniteNumber(value.probeMs) &&
        isFiniteNumber(value.sectionCalls)
      );
    default:
      return false;
  }
}

/** Returns the records of a renderer batch, or undefined when the batch is malformed. */
export function decodeRendererBatch(raw: unknown): LagRecord[] | undefined {
  if (!Array.isArray(raw) || raw.length > MAX_BATCH_RECORDS) return undefined;
  return raw.every(validRendererRecord) ? (raw as LagRecord[]) : undefined;
}
