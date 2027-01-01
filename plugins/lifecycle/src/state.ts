import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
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
  /** Why the lead reopened the approved spec. Shown on the next approval card, cleared when the user approves. */
  reworkReason?: string;
  /** Set at done when the task ended without a merged pull request. */
  outcome?: "closed" | "completed";
  /** Why the task ended without a merged pull request; set together with outcome. */
  reason?: string;
  /** The user removed this pull request from the merge queue: Lead decides does not approve it again, and its merge card says so. */
  mergeDeclined?: number;
  /** How often the task left the merge queue. Never reset: each leave gives its card a new text, so an earlier answer does not fit it. */
  mergeLeaves?: number;
  /** The task is in the merge queue on the user's merge card, the workflow lead's answer to it (by `agent`) or the lead's own decision (by `lead`); only the user's also approves Done. */
  mergeApproval?: { pr: number; archive: boolean; by?: "user" | "lead" | "agent" };
  /** The user chose to continue without a backlog task when leaving discuss; never asked again. */
  backlogOffer?: "declined";
  /** The task's pull request was ready to merge the last time the monitor stage checked. */
  mergeReady?: boolean;
  ciPending?: boolean;
  /** The lead's recap for the merge and Done cards. */
  summary?: string;
  /** The summary the user confirmed on a card when leaving discuss. The designer gets it word for word. */
  understanding?: string;
  /** PR number whose merge was announced to the user, so the announcement comes once. */
  mergeNoticeSent?: number;
  /** The user waived the task's local scenario checks, in `stage`, at epoch ms `at`. Lasts for the rest of the task. */
  checksWaived?: { by: "user" | "lead"; stage: Stage; at: number };
  /** Epoch ms when the current stage started. */
  stageEnteredAt?: number;
  /** Epoch ms of each gate try in the current stage. */
  gateTries?: number[];
}
export interface Checkout {
  /** Top folder of this checkout. */
  root: string;
  /** The repository's primary checkout, which linked worktrees belong to. */
  primary: string;
  /** True in a linked worktree, where a task's work happens. */
  isTaskWorktree: boolean;
}

export const TASK_FOLDER = ".pi-gui/bundled-plugins/lifecycle/";
export const TASK_DIR = join(".pi-gui", "bundled-plugins", "lifecycle");
/** Where tasks started before the move keep their files until they are moved. */
export const OLD_TASK_DIR = join(".pi", "task");

function hasLifecycleState(folder: string): boolean {
  try {
    const raw = JSON.parse(readFileSync(join(folder, "state.json"), "utf8")) as { stage?: unknown };
    return isStage(raw.stage);
  } catch {
    return false;
  }
}

/**
 * The lifecycle's task folder. A task still in the old `.pi/task/` folder is moved here once the
 * new folder is kept out of git. Until the move succeeds, the old folder is used.
 */
export function taskDir(root: string): string {
  const dir = join(root, TASK_DIR);
  const old = join(root, OLD_TASK_DIR);
  if (existsSync(join(dir, "state.json")) || !hasLifecycleState(old)) return dir;
  try {
    keepOutOfGit(root);
    mkdirSync(dirname(dir), { recursive: true });
    renameSync(old, dir);
    return dir;
  } catch {
    // Another process moved it first, or the exclude file or the new folder cannot be written.
    return existsSync(join(dir, "state.json")) ? dir : old;
  }
}

export function checksPath(root: string): string {
  return join(taskDir(root), "checks.json");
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

export function approvedByUser(
  approval: TaskState["mergeApproval"],
): approval is NonNullable<TaskState["mergeApproval"]> {
  return approval !== undefined && approval.by !== "lead" && approval.by !== "agent";
}

function isMergeApproval(value: unknown): value is NonNullable<TaskState["mergeApproval"]> {
  const approval = value as { pr?: unknown; archive?: unknown; by?: unknown } | null | undefined;
  return (
    typeof approval === "object" &&
    approval !== null &&
    Number.isInteger(approval.pr) &&
    (approval.pr as number) > 0 &&
    typeof approval.archive === "boolean" &&
    (approval.by === undefined ||
      approval.by === "user" ||
      approval.by === "lead" ||
      approval.by === "agent")
  );
}

function isChecksWaived(value: unknown): value is NonNullable<TaskState["checksWaived"]> {
  const waived = value as { by?: unknown; stage?: unknown; at?: unknown } | null | undefined;
  return (
    typeof waived === "object" &&
    waived !== null &&
    (waived.by === "user" || waived.by === "lead") &&
    isStage(waived.stage) &&
    typeof waived.at === "number" &&
    Number.isFinite(waived.at)
  );
}

export function readState(root: string): TaskState | undefined {
  try {
    const raw = JSON.parse(readFileSync(join(taskDir(root), "state.json"), "utf8")) as Record<
      string,
      unknown
    >;
    if (!isStage(raw.stage)) return undefined;
    return {
      stage: raw.stage,
      ...(typeof raw.taskName === "string" ? { taskName: raw.taskName } : {}),
      ...(typeof raw.backlogTask === "string" ? { backlogTask: raw.backlogTask } : {}),
      ...(typeof raw.change === "string" ? { change: raw.change } : {}),
      ...(typeof raw.approvedSpec === "string" ? { approvedSpec: raw.approvedSpec } : {}),
      ...(typeof raw.reworkReason === "string" ? { reworkReason: raw.reworkReason } : {}),
      ...(raw.outcome === "closed" || raw.outcome === "completed" ? { outcome: raw.outcome } : {}),
      ...(typeof raw.reason === "string" ? { reason: raw.reason } : {}),
      ...(isMergeApproval(raw.mergeApproval) ? { mergeApproval: raw.mergeApproval } : {}),
      ...(Number.isInteger(raw.mergeDeclined) && (raw.mergeDeclined as number) > 0
        ? { mergeDeclined: raw.mergeDeclined as number }
        : {}),
      ...(Number.isInteger(raw.mergeLeaves) && (raw.mergeLeaves as number) > 0
        ? { mergeLeaves: raw.mergeLeaves as number }
        : {}),
      ...(raw.backlogOffer === "declined" ? { backlogOffer: "declined" as const } : {}),
      ...(typeof raw.mergeReady === "boolean" ? { mergeReady: raw.mergeReady } : {}),
      ...(typeof raw.ciPending === "boolean" ? { ciPending: raw.ciPending } : {}),
      ...(typeof raw.summary === "string" ? { summary: raw.summary } : {}),
      ...(typeof raw.understanding === "string" ? { understanding: raw.understanding } : {}),
      ...(Number.isInteger(raw.mergeNoticeSent) && (raw.mergeNoticeSent as number) > 0
        ? { mergeNoticeSent: raw.mergeNoticeSent as number }
        : {}),
      ...(isChecksWaived(raw.checksWaived) ? { checksWaived: raw.checksWaived } : {}),
      ...(typeof raw.stageEnteredAt === "number" && Number.isFinite(raw.stageEnteredAt)
        ? { stageEnteredAt: raw.stageEnteredAt }
        : {}),
      ...(Array.isArray(raw.gateTries) &&
      raw.gateTries.every((t) => typeof t === "number" && Number.isFinite(t))
        ? { gateTries: raw.gateTries as number[] }
        : {}),
    };
  } catch {
    return undefined;
  }
}

/**
 * The branch pull requests target. A repository can pin it in `openspec/lifecycle.json`
 * (`{"base": "jk"}`); otherwise it is the branch the primary checkout is on. A detached
 * primary checkout gives no base, never the word "HEAD".
 */
export function readBase(root: string, primaryBranch: string): string | undefined {
  let raw: string | undefined;
  try {
    raw = readFileSync(join(root, "openspec", "lifecycle.json"), "utf8");
  } catch {
    // No lifecycle file, or an unreadable one: fall back to the primary checkout's branch.
  }
  return baseFromLifecycle(raw, primaryBranch);
}

/** The texts under `expensiveChecks` in `openspec/lifecycle.json`. */
export function readExpensiveChecks(root: string): string[] {
  try {
    return expensiveFromLifecycle(readFileSync(join(root, "openspec", "lifecycle.json"), "utf8"));
  } catch {
    return [];
  }
}

/** The pure part of {@link readExpensiveChecks}: the non-empty strings of `expensiveChecks`. */
export function expensiveFromLifecycle(raw: string | undefined): string[] {
  if (raw === undefined) return [];
  try {
    const list = (JSON.parse(raw) as { expensiveChecks?: unknown } | null)?.expensiveChecks;
    return Array.isArray(list)
      ? list.filter((x): x is string => typeof x === "string" && x !== "")
      : [];
  } catch {
    return [];
  }
}

/** The pure part of {@link readBase}: `raw` is the text of `openspec/lifecycle.json`, if any. */
export function baseFromLifecycle(
  raw: string | undefined,
  primaryBranch: string,
): string | undefined {
  if (raw !== undefined) {
    try {
      const parsed = JSON.parse(raw) as { base?: unknown } | null;
      if (typeof parsed?.base === "string" && parsed.base.trim()) return parsed.base.trim();
    } catch {
      // An unparsable file: fall back to the primary checkout's branch.
    }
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

export function keepOutOfGit(root: string): void {
  const gitDir = sharedGitDir(root);
  if (!gitDir) return;
  const exclude = join(gitDir, "info", "exclude");
  const current = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
  if (current.split("\n").includes(TASK_FOLDER)) return;
  mkdirSync(dirname(exclude), { recursive: true });
  writeFileSync(
    exclude,
    `${current}${current === "" || current.endsWith("\n") ? "" : "\n"}${TASK_FOLDER}\n`,
  );
}

/** Task state is local working state: it is written to `.pi-gui/bundled-plugins/lifecycle/` and kept out of git. */
export function writeState(root: string, state: TaskState): void {
  mkdirSync(taskDir(root), { recursive: true });
  keepOutOfGit(root);
  writeFileSync(join(taskDir(root), "state.json"), `${JSON.stringify(state, null, 2)}\n`);
}
