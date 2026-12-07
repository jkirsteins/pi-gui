import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * The folder of the project a session's folder belongs to: the primary checkout for a git worktree,
 * the folder itself otherwise. Git answers it, so it holds before the app has registered a new worktree.
 */
export async function projectDirOf(cwd: string): Promise<string> {
  const here = await realpath(cwd).catch(() => resolve(cwd));
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      { cwd: here },
    );
    const common = stdout.trim();
    if (basename(common) === ".git") return dirname(common);
  } catch {
    // Not a git repository: the folder is the project.
  }
  return here;
}
