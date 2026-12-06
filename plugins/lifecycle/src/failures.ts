import { existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const FAILURE_PREFIX = "Lifecycle cannot run";

export function assetsProblem(error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error);
  return `${FAILURE_PREFIX}: its own files could not be read (${reason}). No stages, gates or edit guard apply in this thread.`;
}

export function gitProblem(cwd: string): string {
  return `${FAILURE_PREFIX}: git could not be run or could not read the repository at ${cwd}, so the task worktree cannot be located. No stages, gates or edit guard apply until git works; it is tried again on every turn.`;
}

export function stateProblem(file: string, error: string): string {
  return `${FAILURE_PREFIX}: the task state file ${file} cannot be read (${error}). The stage cannot change until the file is fixed or removed, and edits are guarded as in stage discuss.`;
}

/**
 * Whether a folder is a linked worktree of an OpenSpec project, judged without git: its nearest
 * `.git` is a file, as in a linked worktree, and `openspec/config.yaml` sits next to it.
 */
export function looksLikeOpenSpecTaskWorktree(cwd: string): boolean {
  let dir = resolve(cwd);
  for (;;) {
    const dotGit = join(dir, ".git");
    if (existsSync(dotGit)) {
      return statSync(dotGit).isFile() && existsSync(join(dir, "openspec", "config.yaml"));
    }
    const parent = dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
}

export function problemsSection(problems: readonly string[]): string {
  return [
    "# Lifecycle problem",
    ...problems.map((problem) => `- ${problem}`),
    "This thread is in a task worktree of a project that uses OpenSpec, so the task lifecycle should apply here. Tell the user about this problem before any task work, and do not change product code unless they tell you to.",
  ].join("\n");
}

/** Remembers which problems a thread was already shown, so each appears in the thread once. */
export function unshown(problems: readonly string[], shown: Set<string>): string[] {
  const fresh = problems.filter((problem) => !shown.has(problem));
  for (const problem of fresh) shown.add(problem);
  return fresh;
}
