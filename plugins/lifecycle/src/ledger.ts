import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Exec } from "./exec.ts";
import { checksPath, keepOutOfGit, taskDir } from "./state.ts";

export interface CheckRun {
  command: string;
  exitCode: number;
  tree: string;
}

/** Unreadable ledger JSON counts as empty. */
export function readLedger(root: string): CheckRun[] {
  const path = checksPath(root);
  if (!existsSync(path)) return [];
  try {
    const runs = (JSON.parse(readFileSync(path, "utf8")) as { runs?: unknown }).runs;
    if (!Array.isArray(runs)) return [];
    return runs.filter(
      (r): r is CheckRun =>
        typeof r?.command === "string" &&
        typeof r.exitCode === "number" &&
        typeof r.tree === "string",
    );
  } catch {
    return [];
  }
}

export function recordRun(root: string, run: CheckRun): void {
  const runs = readLedger(root).filter((r) => !(r.command === run.command && r.tree === run.tree));
  mkdirSync(taskDir(root), { recursive: true });
  keepOutOfGit(root);
  writeFileSync(checksPath(root), `${JSON.stringify({ runs: [...runs, run] }, null, 2)}\n`);
}

/** The tree of HEAD when the worktree is clean, else undefined: unknown code is never recorded or skipped. */
export async function codeState(root: string, exec: Exec): Promise<{ tree: string } | undefined> {
  const status = await exec("git", ["status", "--porcelain", "--untracked-files=all"], {
    cwd: root,
  });
  if (status.code !== 0 || status.stdout.trim() !== "") return undefined;
  const tree = await exec("git", ["rev-parse", "HEAD^{tree}"], { cwd: root });
  const sha = tree.stdout.trim();
  return tree.code === 0 && sha !== "" ? { tree: sha } : undefined;
}

/** The newest recorded run on this code (or one differing only under openspec/) decides. */
export async function passedOnSameCode(
  root: string,
  command: string,
  tree: string,
  exec: Exec,
): Promise<boolean> {
  const runs = readLedger(root)
    .filter((r) => r.command === command)
    .reverse();
  for (const run of runs) {
    if (run.tree !== tree) {
      const diff = await exec(
        "git",
        ["diff", "--quiet", run.tree, tree, "--", ".", ":(exclude)openspec"],
        { cwd: root },
      );
      if (diff.code !== 0) continue;
    }
    return run.exitCode === 0;
  }
  return false;
}
