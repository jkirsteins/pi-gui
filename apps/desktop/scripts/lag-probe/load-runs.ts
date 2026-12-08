import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { isRecordingFileName, type LagRecord } from "../../electron/diagnostics/lag-probe-format";
import type { ReportRun, WorkloadInfo } from "../../electron/diagnostics/lag-report";

/** Where the app writes recordings: the `lag-probe` folder inside its user data folder (app name `pi`). */
export function defaultRecordingDir(): string {
  if (process.platform === "darwin") {
    return join(homedir(), "Library", "Application Support", "pi", "lag-probe");
  }
  if (process.platform === "win32") {
    return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "pi", "lag-probe");
  }
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "pi", "lag-probe");
}

export async function newestRecording(directory: string): Promise<string> {
  if (!existsSync(directory)) throw new Error(`Recording folder not found: ${directory}`);
  const names = (await readdir(directory)).filter(isRecordingFileName).sort();
  const newest = names.at(-1);
  if (!newest) throw new Error(`No recordings in ${directory}`);
  return join(directory, newest);
}

async function readRecording(path: string): Promise<LagRecord[]> {
  const records = (await readFile(path, "utf8"))
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line, index) => {
      try {
        return JSON.parse(line) as LagRecord;
      } catch {
        throw new Error(`${path} line ${index + 1} is not valid JSON`);
      }
    });
  if (records[0]?.type !== "start") throw new Error(`${path} has no start record`);
  return records;
}

async function readWorkload(directory: string): Promise<WorkloadInfo | undefined> {
  const path = join(directory, "workload.json");
  return existsSync(path) ? (JSON.parse(await readFile(path, "utf8")) as WorkloadInfo) : undefined;
}

async function runFromFile(path: string): Promise<ReportRun> {
  const workload = await readWorkload(join(path, ".."));
  return {
    name: basename(path),
    records: await readRecording(path),
    ...(workload ? { workload } : {}),
  };
}

async function runsFromFolder(directory: string): Promise<ReportRun[]> {
  const entries = (await readdir(directory)).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );
  const runFolders = entries.filter((entry) => /^run-\d+$/.test(entry));
  if (runFolders.length > 0) {
    return (
      await Promise.all(runFolders.map((entry) => runsFromFolder(join(directory, entry))))
    ).flat();
  }
  const recordings = entries.filter((entry) => entry.endsWith(".jsonl"));
  const recording = recordings.at(-1);
  if (!recording) throw new Error(`${directory} has no recording (*.jsonl)`);
  const run = await runFromFile(join(directory, recording));
  return [{ ...run, name: basename(directory) }];
}

/** Recording files, or workload output folders (a folder of `run-<n>` folders, or one run folder). */
export async function loadRuns(inputs: readonly string[]): Promise<ReportRun[]> {
  const runs: ReportRun[] = [];
  for (const input of inputs) {
    if (!existsSync(input)) throw new Error(`Input not found: ${input}`);
    runs.push(
      ...((await stat(input)).isDirectory()
        ? await runsFromFolder(input)
        : [await runFromFile(input)]),
    );
  }
  return runs;
}
