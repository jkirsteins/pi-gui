import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { appendFile, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type {
  ProjectScript,
  ScriptRunOutputChunk,
  ScriptRunOutputSnapshot,
  ScriptRunRecord,
  ScriptRunStopReason,
} from "../../contracts/project-runs";
import { appendTerminalReplay } from "../../contracts/terminal-model";
import { readBranchLabel } from "./branch-label";
import { readShellEnvironment, type SpawnProcess } from "./shell-environment";
import {
  SCRIPT_RUNS_PER_PROJECT,
  readScriptRunsFile,
  retainNewestRuns,
  scriptRunsFilePath,
  writeScriptRunsFile,
} from "./script-run-store";
import { buildTerminalEnv } from "../platform/terminal-service";

export type { SpawnProcess };
export { SCRIPT_RUNS_PER_PROJECT };
export const SCRIPT_RUN_STOP_GRACE_MS = 5_000;
export const SCRIPT_RUN_LOG_CAP_BYTES = 5 * 1024 * 1024;
const OUTPUT_BATCH_MS = 50;
const GROUP_POLL_MS = 100;
const CLOSE_DRAIN_MS = 200;

export interface ScriptRunOwnerOptions {
  readonly userDataDir: string;
  readonly getShell: () => string;
  readonly spawnProcess?: SpawnProcess;
  readonly stopGraceMs?: number;
  readonly logCapBytes?: number;
  readonly onChanged: () => void;
  readonly onOutput: (chunk: ScriptRunOutputChunk) => void;
  readonly onEndedByItself: (run: ScriptRunRecord) => void;
}

interface LiveRun {
  child: ChildProcess | undefined;
  stopReason: ScriptRunStopReason | undefined;
  groupEmpty: Promise<void>;
  ended: Promise<void>;
  markEnded: () => void;
  replay: string;
  end: number;
  pending: string;
  pendingStart: number;
  batchTimer: NodeJS.Timeout | undefined;
  logQueue: Promise<void>;
  logSize: number;
  finished: boolean;
}

const nodeRequire = createRequire(__filename);

function defaultSpawn(command: string, args: readonly string[], options: SpawnOptions) {
  if (process.platform === "win32") {
    const crossSpawn = nodeRequire("cross-spawn") as { spawn: typeof nodeSpawn };
    return crossSpawn.spawn(command, [...args], options);
  }
  return nodeSpawn(command, [...args], options);
}

function groupIsEmpty(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH";
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ScriptRunOwner {
  private records: ScriptRunRecord[] = [];
  private pinned = new Map<string, string[]>();
  private readonly live = new Map<string, LiveRun>();
  private readonly memory = new Map<string, { replay: string; end: number }>();
  private readonly starting = new Set<string>();
  private readonly environments = new Map<string, Promise<Record<string, string>>>();
  private saveChain: Promise<void> = Promise.resolve();
  private writable = true;
  private readonly spawnProcess: SpawnProcess;
  private readonly stopGraceMs: number;
  private readonly logCapBytes: number;

  constructor(private readonly options: ScriptRunOwnerOptions) {
    this.spawnProcess = options.spawnProcess ?? defaultSpawn;
    this.stopGraceMs = options.stopGraceMs ?? SCRIPT_RUN_STOP_GRACE_MS;
    this.logCapBytes = options.logCapBytes ?? SCRIPT_RUN_LOG_CAP_BYTES;
  }

  private get filePath(): string {
    return scriptRunsFilePath(this.options.userDataDir);
  }

  private logPath(runId: string): string {
    return join(this.options.userDataDir, "runs", `${runId}.log`);
  }

  async initialize(): Promise<void> {
    const result = await readScriptRunsFile(this.filePath);
    if (result.status === "invalid") {
      console.error(
        `[project-runs] the saved runs are unreadable; starting with no saved runs and leaving the file untouched`,
        result.error,
      );
      this.writable = false;
      return;
    }
    let changed = false;
    const converted = result.file.runs.map((run): ScriptRunRecord => {
      if (run.state !== "running") return run;
      changed = true;
      return { ...run, state: "stopped", stopReason: "app-quit", endedAt: run.startedAt };
    });
    this.records = retainNewestRuns(converted);
    if (this.records.length !== converted.length) changed = true;
    await this.deleteLogsOf(converted.filter((run) => !this.records.includes(run)));
    this.pinned = new Map(
      Object.entries(result.file.pinnedScriptIds).map(([id, ids]) => [id, [...ids]]),
    );
    if (changed) this.save();
  }

  list(): readonly ScriptRunRecord[] {
    return [...this.records];
  }

  activeCount(): number {
    return this.records.filter((run) => run.state === "running").length;
  }

  pinnedScriptIds(workspaceId: string): readonly string[] {
    return [...(this.pinned.get(workspaceId) ?? [])];
  }

  setPinned(workspaceId: string, scriptId: string, pinned: boolean): void {
    const current = this.pinned.get(workspaceId) ?? [];
    const next = pinned
      ? current.includes(scriptId)
        ? current
        : [...current, scriptId]
      : current.filter((id) => id !== scriptId);
    if (next.length > 0) this.pinned.set(workspaceId, next);
    else this.pinned.delete(workspaceId);
    this.save();
  }

  async start(
    workspaceId: string,
    folderPath: string,
    script: ProjectScript,
  ): Promise<ScriptRunRecord> {
    const key = `${workspaceId}\0${script.id}`;
    const folderName = basename(folderPath);
    const alreadyRunning =
      this.starting.has(key) ||
      this.records.some(
        (run) =>
          run.state === "running" && run.workspaceId === workspaceId && run.scriptId === script.id,
      );
    if (alreadyRunning) {
      throw new Error(`${script.name} is already running in ${folderName}`);
    }
    this.starting.add(key);
    try {
      const branchLabel = await readBranchLabel(folderPath);
      const env = await this.environment();
      const record: ScriptRunRecord = {
        id: `run-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`,
        workspaceId,
        folderPath,
        ...(branchLabel ? { branchLabel } : {}),
        scriptId: script.id,
        scriptName: script.name,
        argv: script.argv,
        startedAt: new Date().toISOString(),
        state: "running",
      };
      const live = this.createLive();
      this.live.set(record.id, live);
      this.memory.set(record.id, { replay: "", end: 0 });
      this.records = [...this.records, record];
      await mkdir(join(this.options.userDataDir, "runs"), { recursive: true });
      await writeFile(this.logPath(record.id), "");
      this.launch(record, live, env);
      this.save();
      this.options.onChanged();
      return record;
    } finally {
      this.starting.delete(key);
    }
  }

  stop(runId: string, reason: ScriptRunStopReason = "user"): void {
    const live = this.live.get(runId);
    const run = this.records.find((entry) => entry.id === runId);
    if (!live || !run || run.state !== "running" || live.stopReason) return;
    live.stopReason = reason;
    const child = live.child;
    const pid = child?.pid;
    if (!child || pid === undefined) return;
    if (process.platform === "win32") {
      this.stopOnWindows(live, child, pid);
      return;
    }
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      // The group is already gone.
    }
    this.watchGroup(live, pid).catch((error: unknown) => {
      console.warn("[project-runs] watching the process group failed", error);
    });
  }

  setArchived(runId: string, archived: boolean): void {
    const run = this.records.find((entry) => entry.id === runId);
    if (!run) throw new Error(`Unknown run: ${runId}`);
    if (run.state === "running") throw new Error("A running script cannot be archived");
    const { archivedAt: _previous, ...rest } = run;
    this.replaceRecord(runId, archived ? { ...rest, archivedAt: new Date().toISOString() } : rest);
    this.save();
    this.options.onChanged();
  }

  async output(runId: string): Promise<ScriptRunOutputSnapshot> {
    const held = this.memory.get(runId);
    if (held) return { runId, text: held.replay, end: held.end };
    try {
      const text = await readFile(this.logPath(runId), "utf8");
      return { runId, text, end: text.length };
    } catch {
      return { runId, text: "", end: 0 };
    }
  }

  async stopAllForQuit(): Promise<void> {
    const active = this.records.filter((run) => run.state === "running");
    for (const run of active) this.stop(run.id, "app-quit");
    await Promise.all(
      active.flatMap((run) => {
        const live = this.live.get(run.id);
        return live ? [live.groupEmpty, live.ended] : [];
      }),
    );
    await this.flush();
  }

  async flush(): Promise<void> {
    await this.saveChain;
    await Promise.all([...this.live.values()].map((live) => live.logQueue));
  }

  private createLive(): LiveRun {
    let markEnded = () => {};
    const ended = new Promise<void>((resolve) => {
      markEnded = resolve;
    });
    return {
      child: undefined,
      stopReason: undefined,
      groupEmpty: Promise.resolve(),
      ended,
      markEnded,
      replay: "",
      end: 0,
      pending: "",
      pendingStart: 0,
      batchTimer: undefined,
      logQueue: Promise.resolve(),
      logSize: 0,
      finished: false,
    };
  }

  private environment(): Promise<Record<string, string>> {
    let shell: string;
    try {
      shell = this.options.getShell();
    } catch (error) {
      console.warn("[project-runs] no usable shell; using the app environment", error);
      return Promise.resolve(buildTerminalEnv());
    }
    let cached = this.environments.get(shell);
    if (!cached) {
      cached = readShellEnvironment(shell, buildTerminalEnv(), this.spawnProcess);
      this.environments.set(shell, cached);
    }
    return cached.then((env) => {
      const next: Record<string, string> = { ...env, FORCE_COLOR: "1", TERM: "xterm-256color" };
      delete next.TERMINFO;
      delete next.TERMINFO_DIRS;
      return next;
    });
  }

  private launch(record: ScriptRunRecord, live: LiveRun, env: Record<string, string>): void {
    const [command, ...args] = record.argv;
    const options: SpawnOptions = {
      cwd: record.folderPath,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      ...(process.platform === "win32" ? { windowsHide: true } : { detached: true }),
    };
    let child: ChildProcess;
    try {
      child = this.spawnProcess(command ?? "", args, options);
    } catch (error) {
      this.appendOutput(record.id, live, `Failed to start: ${(error as Error).message}\n`);
      this.finish(record.id, live, null, null);
      return;
    }
    live.child = child;
    for (const stream of [child.stdout, child.stderr]) {
      stream?.setEncoding("utf8");
      stream?.on("data", (data: string) => this.appendOutput(record.id, live, data));
    }
    child.on("error", (error) => {
      if (child.pid === undefined) {
        this.appendOutput(record.id, live, `Failed to start: ${error.message}\n`);
        this.finish(record.id, live, null, null);
      } else {
        console.warn("[project-runs] process error", error);
      }
    });
    let exit: { code: number | null; signal: NodeJS.Signals | null } | undefined;
    child.on("exit", (code, signal) => {
      exit = { code, signal };
      setTimeout(() => this.finish(record.id, live, code, signal), CLOSE_DRAIN_MS).unref();
    });
    child.on("close", (code, signal) => {
      if (!live.finished && exit) this.finish(record.id, live, code, signal);
    });
  }

  private finish(
    runId: string,
    live: LiveRun,
    code: number | null,
    signal: NodeJS.Signals | null,
  ): void {
    if (live.finished) return;
    live.finished = true;
    this.flushPending(runId, live);
    const run = this.records.find((entry) => entry.id === runId);
    if (!run) return;
    const state = live.stopReason ? "stopped" : code === 0 && !signal ? "succeeded" : "failed";
    const ended: ScriptRunRecord = {
      ...run,
      state,
      endedAt: new Date().toISOString(),
      ...(live.stopReason ? { stopReason: live.stopReason } : {}),
      ...(code !== null ? { exitCode: code } : {}),
      ...(signal ? { signal } : {}),
    };
    this.replaceRecord(runId, ended);
    this.save();
    this.options.onChanged();
    live.markEnded();
    if (!live.stopReason) this.options.onEndedByItself(ended);
  }

  private async watchGroup(live: LiveRun, pid: number): Promise<void> {
    let resolveEmpty = () => {};
    live.groupEmpty = new Promise<void>((resolve) => {
      resolveEmpty = resolve;
    });
    const startedAt = Date.now();
    let killed = false;
    while (!groupIsEmpty(pid)) {
      await sleep(GROUP_POLL_MS);
      if (!killed && Date.now() - startedAt >= this.stopGraceMs && !groupIsEmpty(pid)) {
        killed = true;
        try {
          process.kill(-pid, "SIGKILL");
        } catch {
          // Gone between the check and the kill.
        }
      }
    }
    resolveEmpty();
  }

  private stopOnWindows(live: LiveRun, child: ChildProcess, pid: number): void {
    const taskkill = (force: boolean) => {
      const args = ["/pid", String(pid), "/T", ...(force ? ["/F"] : [])];
      try {
        this.spawnProcess("taskkill", args, { stdio: "ignore", windowsHide: true });
      } catch (error) {
        console.warn("[project-runs] taskkill failed", error);
      }
    };
    live.groupEmpty = new Promise<void>((resolve) => child.once("exit", () => resolve()));
    taskkill(false);
    setTimeout(() => {
      if (!live.finished) taskkill(true);
    }, this.stopGraceMs).unref();
  }

  private appendOutput(runId: string, live: LiveRun, data: string): void {
    if (data.length === 0) return;
    live.replay = appendTerminalReplay(live.replay, data).replay;
    if (live.pending.length === 0) live.pendingStart = live.end;
    live.end += data.length;
    live.pending += data;
    this.memory.set(runId, { replay: live.replay, end: live.end });
    if (!live.batchTimer) {
      live.batchTimer = setTimeout(() => this.flushPending(runId, live), OUTPUT_BATCH_MS);
    }
    this.appendLog(runId, live, data);
  }

  private flushPending(runId: string, live: LiveRun): void {
    if (live.batchTimer) clearTimeout(live.batchTimer);
    live.batchTimer = undefined;
    if (live.pending.length === 0) return;
    const chunk = { runId, start: live.pendingStart, data: live.pending };
    live.pending = "";
    this.options.onOutput(chunk);
  }

  private appendLog(runId: string, live: LiveRun, data: string): void {
    const path = this.logPath(runId);
    live.logQueue = live.logQueue.then(async () => {
      try {
        await appendFile(path, data);
        live.logSize += Buffer.byteLength(data);
        if (live.logSize > this.logCapBytes) {
          const bytes = await readFile(path);
          let tail = bytes.subarray(bytes.length - Math.floor(this.logCapBytes * 0.8));
          const newline = tail.indexOf(10);
          tail = newline >= 0 ? tail.subarray(newline + 1) : tail;
          await writeFile(path, tail);
          live.logSize = tail.length;
        }
      } catch (error) {
        console.warn("[project-runs] writing a run log failed", error);
      }
    });
  }

  private replaceRecord(runId: string, next: ScriptRunRecord): void {
    this.records = this.records.map((entry) => (entry.id === runId ? next : entry));
  }

  private save(): void {
    const retained = retainNewestRuns(this.records);
    const dropped = this.records.filter((run) => !retained.includes(run));
    this.records = retained;
    this.deleteLogsOf(dropped).catch((error: unknown) => {
      console.warn("[project-runs] deleting run logs failed", error);
    });
    if (!this.writable) return;
    const file = {
      version: 1 as const,
      runs: this.records,
      pinnedScriptIds: Object.fromEntries(this.pinned),
    };
    this.saveChain = this.saveChain
      .then(() => writeScriptRunsFile(this.filePath, file))
      .catch((error: unknown) => {
        console.error("[project-runs] saving the runs failed", error);
      });
  }

  private async deleteLogsOf(runs: readonly ScriptRunRecord[]): Promise<void> {
    await Promise.all(
      runs.map(async (run) => {
        this.memory.delete(run.id);
        this.live.delete(run.id);
        await unlink(this.logPath(run.id)).catch(() => undefined);
      }),
    );
  }
}
