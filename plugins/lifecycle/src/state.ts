import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Exec } from "./exec.ts";
import { isStage, type Stage } from "./stages.ts";

export interface TaskState {
  stage: Stage;
  taskName?: string;
  /** Backlog task the work comes from, upper case, for example TASK-77. */
  backlogTask?: string;
  /** Name of the OpenSpec change this task builds. */
  change?: string;
  /** Fingerprint of the change's delta specs when the user approved the design. */
  approvedSpec?: string;
  /** The user chose "Keep open" on the archive card; the card is not shown again. */
  archiveOffer?: "kept";
  /** The task's pull request was ready to merge the last time the monitor stage checked. */
  mergeReady?: boolean;
}
export interface Checkout {
  /** Top folder of this checkout. */
  root: string;
  /** The repository's primary checkout, which linked worktrees belong to. */
  primary: string;
  /** True in a linked worktree, where a task's work happens. */
  isTaskWorktree: boolean;
}

const IGNORE_LINE = ".pi/task/";

export function taskDir(root: string): string {
  return join(root, ".pi", "task");
}

export async function findCheckout(cwd: string, exec: Exec): Promise<Checkout | undefined> {
  const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd });
  const common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd,
  });
  if (top.code !== 0 || common.code !== 0) return undefined;
  const root = realpathSync(top.stdout.trim());
  const primary = realpathSync(dirname(common.stdout.trim()));
  return { root, primary, isTaskWorktree: root !== primary };
}

export type LoadedState = { state: TaskState } | { missing: true } | { error: string };

export function stateFile(root: string): string {
  return join(taskDir(root), "state.json");
}

/** Reads the task state, telling a missing file apart from one that cannot be used. */
export function loadState(root: string): LoadedState {
  const file = stateFile(root);
  if (!existsSync(file)) return { missing: true };
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  if (!raw || typeof raw !== "object") return { error: "it does not hold a JSON object" };
  if (!isStage(raw.stage)) return { error: `unknown stage ${JSON.stringify(raw.stage)}` };
  return {
    state: {
      stage: raw.stage,
      ...(typeof raw.taskName === "string" ? { taskName: raw.taskName } : {}),
      ...(typeof raw.backlogTask === "string" ? { backlogTask: raw.backlogTask } : {}),
      ...(typeof raw.change === "string" ? { change: raw.change } : {}),
      ...(typeof raw.approvedSpec === "string" ? { approvedSpec: raw.approvedSpec } : {}),
      ...(raw.archiveOffer === "kept" ? { archiveOffer: "kept" as const } : {}),
      ...(typeof raw.mergeReady === "boolean" ? { mergeReady: raw.mergeReady } : {}),
    },
  };
}

/** The task state when it is present and valid. */
export function readState(root: string): TaskState | undefined {
  const loaded = loadState(root);
  return "state" in loaded ? loaded.state : undefined;
}

/**
 * The branch pull requests target. A repository can pin it in `openspec/lifecycle.json`
 * (`{"base": "jk"}`); otherwise it is the branch the primary checkout is on. A detached
 * primary checkout gives no base, never the word "HEAD".
 */
export function readBase(root: string, primaryBranch: string): string | undefined {
  try {
    const raw = JSON.parse(readFileSync(join(root, "openspec", "lifecycle.json"), "utf8")) as {
      base?: unknown;
    };
    if (typeof raw.base === "string" && raw.base.trim()) return raw.base.trim();
  } catch {
    // No lifecycle file, or an unreadable one: fall back to the primary checkout's branch.
  }
  const branch = primaryBranch.trim();
  return branch && branch !== "HEAD" ? branch : undefined;
}

/** A linked worktree's `.git` is a file pointing into the primary checkout's `.git/worktrees`. */
function sharedGitDir(root: string): string | undefined {
  const dotGit = join(root, ".git");
  if (!existsSync(dotGit)) return undefined;
  if (statSync(dotGit).isDirectory()) return dotGit;
  const match = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, "utf8"));
  if (!match) return undefined;
  const gitDir = resolve(root, (match[1] ?? "").trim());
  const commonFile = join(gitDir, "commondir");
  return existsSync(commonFile) ? resolve(gitDir, readFileSync(commonFile, "utf8").trim()) : gitDir;
}

function keepOutOfGit(root: string): void {
  const gitDir = sharedGitDir(root);
  if (!gitDir) return;
  const exclude = join(gitDir, "info", "exclude");
  const current = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
  if (current.split("\n").includes(IGNORE_LINE)) return;
  mkdirSync(dirname(exclude), { recursive: true });
  writeFileSync(
    exclude,
    `${current}${current === "" || current.endsWith("\n") ? "" : "\n"}${IGNORE_LINE}\n`,
  );
}

/** Task state is local working state: it is written to `.pi/task/` and kept out of git. */
export function writeState(root: string, state: TaskState): void {
  mkdirSync(taskDir(root), { recursive: true });
  keepOutOfGit(root);
  writeFileSync(stateFile(root), `${JSON.stringify(state, null, 2)}\n`);
}
