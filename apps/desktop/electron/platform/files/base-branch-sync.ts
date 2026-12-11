import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { BaseSyncStatus } from "../../../contracts/ipc";
import { readBase } from "../../../../../plugins/lifecycle/src/state";
import { isolatedGitEnvironment } from "./git-environment";

const run = promisify(execFile);

export const FETCH_TIMEOUT_MS = 30_000;

/** No askpass program may answer a credential request either. */
const NO_PROMPT = { GIT_ASKPASS: "", SSH_ASKPASS_REQUIRE: "never" };

const fetchedAtByProject = new Map<string, number>();

async function git(cwd: string, args: string[], timeout?: number): Promise<string> {
  try {
    const { stdout } = await run("git", args, {
      cwd,
      env: isolatedGitEnvironment(NO_PROMPT),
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
    // The full name, because `--abbrev-ref` prints `heads/<branch>` when a tag has the same name.
    const head = await git(projectPath, ["rev-parse", "--symbolic-full-name", "HEAD"]);
    return readBase(projectPath, head.replace(/^refs\/heads\//, ""));
  } catch {
    return undefined;
  }
}

/** Fetches in flight, by project and base; a second caller joins the running one. */
const running = new Map<string, Promise<void>>();

/** Updates `origin/<base>` explicitly: a plain `git fetch origin <base>` leaves it alone in a single-branch clone. */
async function runFetch(cwd: string, base: string, timeoutMs: number): Promise<void> {
  await git(
    cwd,
    [
      "fetch",
      "--no-tags",
      "--refmap=",
      "--no-recurse-submodules",
      "origin",
      `+refs/heads/${base}:refs/remotes/origin/${base}`,
    ],
    timeoutMs,
  );
}

/** Fetches the base branch, or joins the fetch already running for this project and base. */
export function fetchBase(cwd: string, base: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<void> {
  const key = `${cwd}\n${base}`;
  const current = running.get(key);
  if (current) return current;
  const job = runFetch(cwd, base, timeoutMs).finally(() => running.delete(key));
  running.set(key, job);
  return job;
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
    const line = await git(projectPath, [
      "for-each-ref",
      "--format=%(upstream) %(upstream:short)",
      `refs/heads/${base}`,
    ]);
    const [upstreamRef, upstream] = line.split(" ");
    if (!upstreamRef || !upstream) return null;
    const counts = await git(projectPath, [
      "rev-list",
      "--left-right",
      "--count",
      `refs/heads/${base}...${upstreamRef}`,
      "--",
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
