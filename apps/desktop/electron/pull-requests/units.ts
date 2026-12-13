import { stat } from "node:fs/promises";
import { join } from "node:path";
import { taskDir } from "../../../../plugins/lifecycle/src/state";

export interface PullRequestUnit {
  readonly path: string;
  readonly refresh: boolean;
}

async function isFile(path: string): Promise<boolean> {
  return (await stat(path).catch(() => undefined))?.isFile() ?? false;
}

/** A tracked folder is a linked git worktree (`.git` is a file) with lifecycle task state (`.pi-gui/bundled-plugins/lifecycle/state.json`; an old `.pi/task/` folder is moved there first). */
export async function isTaskFolder(path: string): Promise<boolean> {
  return (await isFile(join(path, ".git"))) && (await isFile(join(taskDir(path), "state.json")));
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
