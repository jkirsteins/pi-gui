import { join } from "node:path";
import {
  SCRIPT_RUN_ID_PATTERN,
  type ScriptRunRecord,
  type ScriptRunState,
  type ScriptRunStopReason,
} from "../../contracts/project-runs";
import { readJsonWithBackup, writeFileAtomicQueued } from "../persistence/atomic-file-write";

export const SCRIPT_RUNS_PER_PROJECT = 50;
export const SCRIPT_RUNS_FILE_VERSION = 1;

export function scriptRunsFilePath(userDataDir: string): string {
  return join(userDataDir, "runs.json");
}

export interface ScriptRunsFile {
  readonly version: typeof SCRIPT_RUNS_FILE_VERSION;
  readonly runs: readonly ScriptRunRecord[];
  readonly pinnedScriptIds: Readonly<Record<string, readonly string[]>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function fail(field: string): never {
  throw new Error(`Invalid runs field ${field}; original data was retained.`);
}

function knownKeys(record: Record<string, unknown>, keys: readonly string[], path: string): void {
  for (const key of Object.keys(record)) {
    if (!keys.includes(key)) fail(`${path}.${key} (unsupported field)`);
  }
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value) fail(field);
  return value;
}

function requireRunId(value: unknown, field: string): string {
  const id = requireString(value, field);
  if (!SCRIPT_RUN_ID_PATTERN.test(id)) fail(field);
  return id;
}

function optionalString(value: unknown, field: string): string | undefined {
  return value === undefined ? undefined : requireString(value, field);
}

function optionalInteger(value: unknown, field: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value)) fail(field);
  return value;
}

const STATES: readonly ScriptRunState[] = ["running", "succeeded", "failed", "stopped"];
const STOP_REASONS: readonly ScriptRunStopReason[] = ["user", "app-quit"];

function decodeRun(value: unknown, path: string): ScriptRunRecord {
  if (!isRecord(value)) fail(path);
  knownKeys(
    value,
    [
      "id",
      "workspaceId",
      "folderPath",
      "branchLabel",
      "scriptId",
      "scriptName",
      "argv",
      "startedAt",
      "endedAt",
      "state",
      "stopReason",
      "exitCode",
      "signal",
      "archivedAt",
    ],
    path,
  );
  const state = value.state;
  if (!STATES.includes(state as ScriptRunState)) fail(`${path}.state`);
  const stopReason = value.stopReason;
  if (stopReason !== undefined && !STOP_REASONS.includes(stopReason as ScriptRunStopReason)) {
    fail(`${path}.stopReason`);
  }
  if (!Array.isArray(value.argv) || value.argv.length === 0) fail(`${path}.argv`);
  const argv = value.argv.map((part, index) => {
    if (typeof part !== "string") fail(`${path}.argv[${index}]`);
    return part;
  });
  const branchLabel = optionalString(value.branchLabel, `${path}.branchLabel`);
  const endedAt = optionalString(value.endedAt, `${path}.endedAt`);
  const exitCode = optionalInteger(value.exitCode, `${path}.exitCode`);
  const signal = optionalString(value.signal, `${path}.signal`);
  const archivedAt = optionalString(value.archivedAt, `${path}.archivedAt`);
  return {
    id: requireRunId(value.id, `${path}.id`),
    workspaceId: requireString(value.workspaceId, `${path}.workspaceId`),
    folderPath: requireString(value.folderPath, `${path}.folderPath`),
    ...(branchLabel ? { branchLabel } : {}),
    scriptId: requireString(value.scriptId, `${path}.scriptId`),
    scriptName: requireString(value.scriptName, `${path}.scriptName`),
    argv,
    startedAt: requireString(value.startedAt, `${path}.startedAt`),
    ...(endedAt ? { endedAt } : {}),
    state: state as ScriptRunState,
    ...(stopReason ? { stopReason: stopReason as ScriptRunStopReason } : {}),
    ...(exitCode !== undefined ? { exitCode } : {}),
    ...(signal ? { signal } : {}),
    ...(archivedAt ? { archivedAt } : {}),
  };
}

export function decodeScriptRunsFile(value: unknown): ScriptRunsFile {
  if (!isRecord(value)) {
    throw new Error("Invalid runs: expected an object; original data was retained.");
  }
  knownKeys(value, ["version", "runs", "pinnedScriptIds"], "runs");
  if (value.version !== SCRIPT_RUNS_FILE_VERSION) fail("version");
  if (!Array.isArray(value.runs)) fail("runs");
  if (!isRecord(value.pinnedScriptIds)) fail("pinnedScriptIds");
  const pinnedScriptIds: Record<string, readonly string[]> = {};
  for (const [workspaceId, ids] of Object.entries(value.pinnedScriptIds)) {
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string" || !id)) {
      fail(`pinnedScriptIds.${workspaceId}`);
    }
    pinnedScriptIds[workspaceId] = ids as string[];
  }
  return {
    version: SCRIPT_RUNS_FILE_VERSION,
    runs: value.runs.map((entry, index) => decodeRun(entry, `runs[${index}]`)),
    pinnedScriptIds,
  };
}

export type ReadScriptRunsResult =
  | { readonly status: "ok"; readonly file: ScriptRunsFile }
  | { readonly status: "invalid"; readonly error: unknown };

export async function readScriptRunsFile(filePath: string): Promise<ReadScriptRunsResult> {
  try {
    const result = await readJsonWithBackup(filePath);
    if (result.value === undefined) {
      if (result.corrupted) {
        throw new Error(`Invalid runs at ${filePath}; original data was retained.`);
      }
      return {
        status: "ok",
        file: { version: SCRIPT_RUNS_FILE_VERSION, runs: [], pinnedScriptIds: {} },
      };
    }
    return { status: "ok", file: decodeScriptRunsFile(result.value) };
  } catch (error) {
    return { status: "invalid", error };
  }
}

export async function writeScriptRunsFile(filePath: string, file: ScriptRunsFile): Promise<void> {
  decodeScriptRunsFile(file);
  await writeFileAtomicQueued(filePath, `${JSON.stringify(file, null, 2)}\n`, decodeScriptRunsFile);
}

/** Per project: every running run, then the newest other runs up to the limit. */
export function retainNewestRuns(
  runs: readonly ScriptRunRecord[],
  perProject = SCRIPT_RUNS_PER_PROJECT,
): ScriptRunRecord[] {
  const byProject = new Map<string, ScriptRunRecord[]>();
  for (const run of runs) {
    const list = byProject.get(run.workspaceId);
    if (list) list.push(run);
    else byProject.set(run.workspaceId, [run]);
  }
  const kept = new Set<ScriptRunRecord>();
  for (const list of byProject.values()) {
    const active = list.filter((run) => run.state === "running");
    for (const run of active) kept.add(run);
    const room = Math.max(0, perProject - active.length);
    const others = list
      .filter((run) => run.state !== "running")
      .map((run, index) => ({ run, index }))
      .sort((a, b) => b.run.startedAt.localeCompare(a.run.startedAt) || a.index - b.index);
    for (const { run } of others.slice(0, room)) kept.add(run);
  }
  return runs.filter((run) => kept.has(run));
}
