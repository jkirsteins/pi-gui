import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { BaseSyncStatus } from "../../../contracts/ipc";
import { readBase } from "../../../../../plugins/lifecycle/src/state";
import { isolatedGitEnvironment } from "./git-environment";

const run = promisify(execFile);

export const FETCH_TIMEOUT_MS = 30_000;

const fetchedAtByProject = new Map<string, number>();

async function git(cwd: string, args: string[], timeout?: number): Promise<string> {
  try {
    const { stdout } = await run("git", args, {
      cwd,
      env: isolatedGitEnvironment(),
      ...(timeout === undefined ? {} : { timeout }),
    });
    return stdout.trim();
  } catch (error) {
    const failure = error as { killed?: boolean; stderr?: string };
    if (timeout !== undefined && failure.killed) {
      throw new Error(`git fetch timed out after ${Math.round(timeout / 1000)} s`);
    }
    throw new Error(
      failure.stderr?.trim() || (error instanceof Error ? error.message : String(error)),
    );
  }
}

/** The project's base branch, or undefined when there is none or the folder is not a git repository. */
export async function readProjectBase(projectPath: string): Promise<string | undefined> {
  try {
    return readBase(projectPath, await git(projectPath, ["rev-parse", "--abbrev-ref", "HEAD"]));
  } catch {
    return undefined;
  }
}

/** Updates `origin/<base>` explicitly: a plain `git fetch origin <base>` leaves it alone in a single-branch clone. */
export async function fetchBase(
  cwd: string,
  base: string,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<void> {
  await git(cwd, ["fetch", "origin", `+refs/heads/${base}:refs/remotes/origin/${base}`], timeoutMs);
}

export async function readBaseSync(
  projectPath: string,
  options: { readonly fetch: boolean; readonly timeoutMs?: number },
): Promise<BaseSyncStatus | null> {
  const base = await readProjectBase(projectPath);
  if (!base) return null;
  let fetchError: string | undefined;
  if (options.fetch) {
    try {
      await fetchBase(projectPath, base, options.timeoutMs);
      fetchedAtByProject.set(projectPath, Date.now());
    } catch (error) {
      fetchError = error instanceof Error ? error.message : String(error);
    }
  }
  try {
    const upstream = await git(projectPath, ["rev-parse", "--abbrev-ref", `${base}@{upstream}`]);
    const counts = await git(projectPath, [
      "rev-list",
      "--left-right",
      "--count",
      `${base}...${base}@{upstream}`,
    ]);
    const [ahead, behind] = counts.split(/\s+/).map(Number);
    if (ahead === undefined || behind === undefined) return null;
    const fetchedAt = fetchedAtByProject.get(projectPath);
    return {
      base,
      upstream,
      ahead,
      behind,
      ...(fetchedAt === undefined ? {} : { fetchedAt }),
      ...(fetchError === undefined ? {} : { fetchError }),
    };
  } catch {
    return null;
  }
}
