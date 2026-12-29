import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Exec } from "./exec.ts";
import { checksPath, keepOutOfGit, taskDir } from "./state.ts";

export interface CheckRun {
  command: string;
  exitCode: number;
  tree: string;
  /** Epoch ms when the run ended. Runs recorded before this field existed have none. */
  at?: number;
}

/** Unreadable ledger JSON counts as empty. */
export function readLedger(root: string): CheckRun[] {
  const path = checksPath(root);
  if (!existsSync(path)) return [];
  try {
    const runs = (JSON.parse(readFileSync(path, "utf8")) as { runs?: unknown }).runs;
    if (!Array.isArray(runs)) return [];
    return runs
      .filter(
        (r): r is CheckRun =>
          typeof r?.command === "string" &&
          typeof r.exitCode === "number" &&
          typeof r.tree === "string",
      )
      .map((r) => {
        const { at, ...rest } = r;
        return typeof at === "number" && Number.isFinite(at) ? { ...rest, at } : rest;
      });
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

/** A command passed on the same code when a recorded pass has this tree, or differs only under openspec/. */
export async function passedOnSameCode(
  root: string,
  command: string,
  tree: string,
  exec: Exec,
): Promise<boolean> {
  const trees = new Set(
    readLedger(root)
      .filter((r) => r.command === command && r.exitCode === 0)
      .map((r) => r.tree),
  );
  if (trees.has(tree)) return true;
  for (const recorded of trees) {
    const diff = await exec(
      "git",
      ["diff", "--quiet", recorded, tree, "--", ".", ":(exclude)openspec"],
      { cwd: root },
    );
    if (diff.code === 0) return true;
  }
  return false;
}
