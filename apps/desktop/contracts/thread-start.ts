import type { NewThreadEnvironment } from "./desktop-state";

/** The title of a starting thread, the same one its real thread has until its auto title. */
export const THREAD_START_TITLE = "New thread";

export type ThreadStartStepId = "disk" | "flags" | "worktree" | "load" | "session" | "publish";

export const THREAD_START_STEP_LABELS: Record<ThreadStartStepId, string> = {
  disk: "Waiting for disk space",
  flags: "Checking extension flags",
  worktree: "Creating worktree",
  load: "Loading worktree",
  session: "Starting pi",
  publish: "Opening thread",
};

export interface ThreadStartStep {
  readonly id: ThreadStartStepId;
  readonly state: "running" | "done" | "failed";
  readonly startedAt: string;
  /** Set once the step is done or failed. */
  readonly durationMs?: number;
}

export interface ThreadStartRecord {
  /** sessionKey of the thread it becomes. */
  readonly id: string;
  readonly workspaceId: string;
  readonly sessionId: string;
  /** The project folder it lists under. */
  readonly rootWorkspaceId: string;
  readonly environment: NewThreadEnvironment;
  readonly prompt: string;
  readonly createdAt: string;
  readonly status: "running" | "failed";
  readonly steps: readonly ThreadStartStep[];
  readonly error?: string;
}

/** "<n> ms" below one second, else "<n.n> s". */
export function formatStepDuration(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}
