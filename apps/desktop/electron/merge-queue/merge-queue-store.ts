import {
  MERGE_QUEUE_FILE_VERSION,
  type MergeLaneRecord,
  type MergeQueueEntryRecord,
  type MergeQueueFix,
  type MergeQueueStep,
} from "../../contracts/merge-queue";
import { readJsonWithBackup, writeFileAtomicQueued } from "../persistence/atomic-file-write";

export interface MergeQueueFile {
  readonly entries: readonly MergeQueueEntryRecord[];
  readonly lanes: readonly MergeLaneRecord[];
}

const STEPS: readonly MergeQueueStep[] = ["waiting", "updating", "checks", "merging", "fixing"];
const FIXES: readonly MergeQueueFix[] = ["ci", "update", "merge"];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const optionalText = (value: unknown) => value === undefined || text(value);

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
    !optionalText(value.testedHead) ||
    !optionalText(value.testedBase) ||
    !optionalText(value.rerunHead) ||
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

function decode(value: unknown): MergeQueueFile {
  if (
    !isObject(value) ||
    value.version !== MERGE_QUEUE_FILE_VERSION ||
    !Array.isArray(value.entries) ||
    !Array.isArray(value.lanes)
  ) {
    throw new Error("Invalid merge-queue.json; original data was retained.");
  }
  return { entries: value.entries.map(decodeEntry), lanes: value.lanes.map(decodeLane) };
}

/** An absent file is an empty queue; a file that does not decode throws and is never written over. */
export async function readMergeQueueFile(filePath: string): Promise<MergeQueueFile> {
  const result = await readJsonWithBackup(filePath);
  if (result.value === undefined && !result.corrupted) return { entries: [], lanes: [] };
  if (result.corrupted && !result.recovered) {
    throw new Error(`Invalid merge queue at ${filePath}; original data was retained.`);
  }
  return decode(result.value);
}

export async function writeMergeQueueFile(filePath: string, file: MergeQueueFile): Promise<void> {
  const payload = { version: MERGE_QUEUE_FILE_VERSION, entries: file.entries, lanes: file.lanes };
  await writeFileAtomicQueued(filePath, `${JSON.stringify(payload, null, 2)}\n`, decode);
}
