import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { baseFromLifecycle } from "../../../../plugins/lifecycle/src/state";

const run = promisify(execFile);

async function git(cwd: string, ...args: string[]): Promise<string | undefined> {
  try {
    const { stdout } = await run("git", args, { cwd });
    return stdout.trim();
  } catch {
    return undefined;
  }
}

const MAX_LIFECYCLE_BYTES = 4096;

/** Text of `openspec/lifecycle.json`, only when it is a small regular file the repository really holds. */
async function readLifecycleJson(checkoutPath: string): Promise<string | undefined> {
  try {
    if (!(await lstat(join(checkoutPath, "openspec"))).isDirectory()) return undefined;
    const handle = await open(
      join(checkoutPath, "openspec", "lifecycle.json"),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > MAX_LIFECYCLE_BYTES) return undefined;
      const buffer = Buffer.alloc(info.size);
      const { bytesRead } = await handle.read(buffer, 0, info.size, 0);
      return buffer.subarray(0, bytesRead).toString("utf8");
    } finally {
      await handle.close();
    }
  } catch {
    return undefined;
  }
}

/** The branch the primary checkout is on, from Git's own worktree list; the main worktree comes first. */
async function primaryBranch(checkoutPath: string): Promise<string> {
  const list = await git(checkoutPath, "worktree", "list", "--porcelain");
  const block = (list ?? "").split(/\r?\n\r?\n/)[0] ?? "";
  const match = /^branch refs\/heads\/(.+)$/m.exec(block);
  return match?.[1] ?? "";
}

/**
 * The ref a task's pull request targets: the lifecycle base, as `origin/<base>` when that remote
 * branch exists. A tag or branch with the same short name would win in Git, so then the full ref is used.
 */
export async function taskBaseRef(checkoutPath: string): Promise<string | undefined> {
  const base = baseFromLifecycle(
    await readLifecycleJson(checkoutPath),
    await primaryBranch(checkoutPath),
  );
  if (!base) return undefined;
  const hasRemote = Boolean(
    await git(checkoutPath, "rev-parse", "--verify", "--quiet", `refs/remotes/origin/${base}`),
  );
  const short = hasRemote ? `origin/${base}` : base;
  const full = hasRemote ? `refs/remotes/origin/${base}` : `refs/heads/${base}`;
  if ((await git(checkoutPath, "rev-parse", "--symbolic-full-name", short)) === full) return short;
  if (await git(checkoutPath, "rev-parse", "--verify", "--quiet", full)) return full;
  return short;
}
