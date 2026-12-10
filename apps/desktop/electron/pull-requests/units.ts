import { stat } from "node:fs/promises";
import { join } from "node:path";

export interface PullRequestUnit {
  readonly path: string;
  readonly refresh: boolean;
}

async function isFile(path: string): Promise<boolean> {
  return (await stat(path).catch(() => undefined))?.isFile() ?? false;
}

/** A tracked folder is a linked git worktree (`.git` is a file) with `.pi/task/state.json`. */
export async function isTaskFolder(path: string): Promise<boolean> {
  return (
    (await isFile(join(path, ".git"))) && (await isFile(join(path, ".pi", "task", "state.json")))
  );
}

export async function pullRequestUnits(
  folders: readonly { readonly path: string; readonly hasUnarchivedThread: boolean }[],
): Promise<PullRequestUnit[]> {
  const units: PullRequestUnit[] = [];
  for (const folder of folders) {
    if (await isTaskFolder(folder.path)) {
      units.push({ path: folder.path, refresh: folder.hasUnarchivedThread });
    }
  }
  return units;
}
