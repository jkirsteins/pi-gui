import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** An empty file in a linked worktree's git folder that makes its threads Freeform. */
export const FREEFORM_MARK = "pi-gui-freeform";

/** The git folder of a linked worktree, or undefined for any other folder. */
function worktreeGitDir(root: string): string | undefined {
  let link: string;
  try {
    link = readFileSync(join(root, ".git"), "utf8");
  } catch {
    return undefined;
  }
  const dir = /^gitdir: (.+)$/m.exec(link)?.[1]?.trim();
  return dir ? resolve(dirname(join(root, ".git")), dir) : undefined;
}

export function isFreeform(root: string): boolean {
  const dir = worktreeGitDir(root);
  return dir !== undefined && existsSync(join(dir, FREEFORM_MARK));
}

export function markFreeform(root: string): void {
  const dir = worktreeGitDir(root);
  if (!dir) throw new Error(`Not a linked git worktree: ${root}`);
  writeFileSync(join(dir, FREEFORM_MARK), "");
}
