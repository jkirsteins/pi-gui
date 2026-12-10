import { execFile } from "node:child_process";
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

/**
 * Text of `openspec/lifecycle.json` as committed at HEAD, only when it is a small regular blob.
 * Git never follows a symlink inside a commit, so nothing outside the repository is read.
 */
async function readLifecycleJson(checkoutPath: string): Promise<string | undefined> {
  const entry = await git(checkoutPath, "ls-tree", "-z", "HEAD", "--", "openspec/lifecycle.json");
  const oid = /^(?:100644|100755) blob ([0-9a-f]+)\t/.exec(entry ?? "")?.[1];
  if (!oid) return undefined;
  const size = Number(await git(checkoutPath, "cat-file", "-s", oid));
  if (!(size <= MAX_LIFECYCLE_BYTES)) return undefined;
  return git(checkoutPath, "cat-file", "blob", oid);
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
