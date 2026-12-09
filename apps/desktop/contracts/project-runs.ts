export const SCRIPT_RUN_ID_PATTERN = /^run-[0-9a-z]+-[0-9a-f]{6}$/;

export type ProjectScriptSource = "root" | "package" | "make";

export interface ProjectScript {
  /** `root:<script>`, `package:<package name>:<script>` or `make:<target>`. */
  readonly id: string;
  readonly source: ProjectScriptSource;
  readonly name: string;
  /** The package.json text, or `make <target>`. */
  readonly displayCommand: string;
  /** What is started, for example `["pnpm", "run", "dev"]`. */
  readonly argv: readonly string[];
}

export interface ProjectScriptGroup {
  /** `package.json`, the package name, or `Makefile`. */
  readonly label: string;
  readonly scripts: readonly ProjectScript[];
}

export interface ProjectScriptCatalog {
  readonly workspaceId: string;
  readonly folderName: string;
  readonly branchLabel?: string;
  readonly groups: readonly ProjectScriptGroup[];
  readonly pinnedScriptIds: readonly string[];
}

export type ScriptRunState = "running" | "succeeded" | "failed" | "stopped";
export type ScriptRunStopReason = "user" | "app-quit";

export interface ScriptRunRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly folderPath: string;
  readonly branchLabel?: string;
  readonly scriptId: string;
  readonly scriptName: string;
  readonly argv: readonly string[];
  readonly startedAt: string;
  readonly endedAt?: string;
  readonly state: ScriptRunState;
  readonly stopReason?: ScriptRunStopReason;
  readonly exitCode?: number;
  readonly signal?: string;
  readonly archivedAt?: string;
}

export interface ScriptRunOutputSnapshot {
  readonly runId: string;
  readonly text: string;
  /** Number of characters emitted before this snapshot ends. */
  readonly end: number;
}

export interface ScriptRunOutputChunk {
  readonly runId: string;
  /** Offset of the first character of `data`. */
  readonly start: number;
  readonly data: string;
}

export function formatRunDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  if (totalSeconds < 3600) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

export function scriptRunActivityAt(run: ScriptRunRecord): string {
  return run.endedAt ?? run.startedAt;
}

export function scriptRunEndLabel(run: ScriptRunRecord): string | undefined {
  if (run.state === "stopped" && run.stopReason === "app-quit") {
    return "Stopped (app quit)";
  }
  if (run.exitCode !== undefined) {
    return `Exit code ${run.exitCode}`;
  }
  if (run.signal) {
    return `Signal ${run.signal}`;
  }
  return undefined;
}
