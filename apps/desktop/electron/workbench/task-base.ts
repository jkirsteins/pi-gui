import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { dirname, join } from "node:path";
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

/** The ref a task's pull request targets: the lifecycle base, as `origin/<base>` when that remote branch exists. */
export async function taskBaseRef(checkoutPath: string): Promise<string | undefined> {
  const commonDir = await git(
    checkoutPath,
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  );
  if (!commonDir) return undefined;
  const primary = dirname(commonDir);
  const primaryBranch = (await git(primary, "rev-parse", "--abbrev-ref", "HEAD")) ?? "";
  const base = baseFromLifecycle(await readLifecycleJson(checkoutPath), primaryBranch);
  if (!base) return undefined;
  const remote = await git(
    checkoutPath,
    "rev-parse",
    "--verify",
    "--quiet",
    `refs/remotes/origin/${base}`,
  );
  return remote ? `origin/${base}` : base;
}
