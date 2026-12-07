import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface ProjectOf {
  /** Equal for a repository's primary checkout and all its worktrees, whatever the layout. */
  readonly key: string;
  /** A folder a project-wide server can run in. */
  readonly folder: string;
}

/**
 * The project a session's folder belongs to. Git answers it, so it holds before the app has
 * registered a new worktree: every checkout of a repository shares one git directory, which is
 * the key. A repository made with `--separate-git-dir` keeps that directory outside the checkout,
 * so the key is the directory itself and the folder is the session's.
 */
export async function projectOf(cwd: string): Promise<ProjectOf> {
  const here = await realpath(cwd).catch(() => resolve(cwd));
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      { cwd: here },
    );
    const common = await realpath(stdout.trim());
    if (basename(common) === ".git") return { key: dirname(common), folder: dirname(common) };
    return { key: common, folder: here };
  } catch {
    // Not a git repository: the folder is the project.
  }
  return { key: here, folder: here };
}
