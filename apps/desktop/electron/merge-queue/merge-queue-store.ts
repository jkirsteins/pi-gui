import {
  MERGE_QUEUE_FILE_VERSION,
  type MergeLaneRecord,
  type MergeQueueEntryRecord,
  type MergeQueueFix,
  type MergeQueueMergedRecord,
  type MergeQueueStep,
} from "../../contracts/merge-queue";
import { readJsonWithBackup, writeFileAtomicQueued } from "../persistence/atomic-file-write";

export interface MergeQueueFile {
  readonly entries: readonly MergeQueueEntryRecord[];
  readonly lanes: readonly MergeLaneRecord[];
  /** The last merges, newest first. A file written before this key existed has none. */
  readonly merged?: readonly MergeQueueMergedRecord[];
}

const STEPS: readonly MergeQueueStep[] = ["waiting", "updating", "checks", "merging", "fixing"];
const FIXES: readonly MergeQueueFix[] = ["ci", "update", "merge"];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const optionalText = (value: unknown) => value === undefined || text(value);

const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;

function isChecks(value: unknown): boolean {
  return (
    isObject(value) &&
    isCount(value.total) &&
    isCount(value.done) &&
    Array.isArray(value.failed) &&
    value.failed.every(text)
  );
}

function decodeEntry(value: unknown): MergeQueueEntryRecord {
  if (
    !isObject(value) ||
    !text(value.id) ||
    !text(value.workspaceId) ||
    !text(value.sessionId) ||
    !text(value.path) ||
    !text(value.repository) ||
    !text(value.base) ||
    !Number.isInteger(value.pr) ||
    (value.pr as number) <= 0 ||
    !text(value.url) ||
    !text(value.joinedAt) ||
    !text(value.stepSince) ||
    !STEPS.includes(value.step as MergeQueueStep) ||
    (value.fix !== undefined && !FIXES.includes(value.fix as MergeQueueFix)) ||
    (value.step === "fixing") !== (value.fix !== undefined) ||
    (value.green !== undefined && typeof value.green !== "boolean") ||
    (value.checks !== undefined && !isChecks(value.checks)) ||
    !optionalText(value.failedHead) ||
    !optionalText(value.testedHead) ||
    !optionalText(value.testedBase) ||
    !optionalText(value.rerunHead) ||
    !optionalText(value.pendingHead) ||
    !optionalText(value.pendingSince) ||
    (value.ejectCounted !== undefined && typeof value.ejectCounted !== "string") ||
    (value.retrying !== undefined &&
      (!Array.isArray(value.retrying) || !value.retrying.every(text))) ||
    (value.rerunJobs !== undefined &&
      (!Array.isArray(value.rerunJobs) || !value.rerunJobs.every(text)))
  ) {
    throw new Error("Invalid merge-queue.json: an entry is malformed.");
  }
  return value as unknown as MergeQueueEntryRecord;
}

function decodeLane(value: unknown): MergeLaneRecord {
  if (
    !isObject(value) ||
    !text(value.repository) ||
    !text(value.base) ||
    !Number.isInteger(value.ejectsInRow) ||
    (value.ejectsInRow as number) < 0 ||
    !optionalText(value.pausedAt)
  ) {
    throw new Error("Invalid merge-queue.json: a lane is malformed.");
  }
  return value as unknown as MergeLaneRecord;
}

function decodeMerged(value: unknown): MergeQueueMergedRecord {
  if (
    !isObject(value) ||
    !text(value.id) ||
    !text(value.workspaceId) ||
    !text(value.sessionId) ||
    !text(value.title) ||
    !optionalText(value.backlogTask) ||
    !text(value.repository) ||
    !text(value.base) ||
    !Number.isInteger(value.pr) ||
    (value.pr as number) <= 0 ||
    !text(value.url) ||
    !text(value.joinedAt) ||
    !text(value.mergedAt)
  ) {
    throw new Error("Invalid merge-queue.json: a merged task is malformed.");
  }
  return value as unknown as MergeQueueMergedRecord;
}

function decode(value: unknown): Required<MergeQueueFile> {
  if (
    !isObject(value) ||
    value.version !== MERGE_QUEUE_FILE_VERSION ||
    !Array.isArray(value.entries) ||
    !Array.isArray(value.lanes) ||
    (value.merged !== undefined && !Array.isArray(value.merged))
  ) {
    throw new Error("Invalid merge-queue.json; original data was retained.");
  }
  return {
    entries: value.entries.map(decodeEntry),
    lanes: value.lanes.map(decodeLane),
    merged: ((value.merged as unknown[] | undefined) ?? []).map(decodeMerged),
  };
}

/** An absent file is an empty queue; a file that does not decode throws and is never written over. */
export async function readMergeQueueFile(filePath: string): Promise<Required<MergeQueueFile>> {
  const result = await readJsonWithBackup(filePath);
  if (result.value === undefined && !result.corrupted)
    return { entries: [], lanes: [], merged: [] };
  if (result.corrupted && !result.recovered) {
    throw new Error(`Invalid merge queue at ${filePath}; original data was retained.`);
  }
  return decode(result.value);
}

export async function writeMergeQueueFile(filePath: string, file: MergeQueueFile): Promise<void> {
  const payload = {
    version: MERGE_QUEUE_FILE_VERSION,
    entries: file.entries,
    lanes: file.lanes,
    merged: file.merged ?? [],
  };
  // A file that does not decode turns the queue off at the next start, so it is never written.
  decode(payload);
  await writeFileAtomicQueued(filePath, `${JSON.stringify(payload, null, 2)}\n`, decode);
}
