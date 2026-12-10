import { execFile } from "node:child_process";
import { dirname } from "node:path";
import { promisify } from "node:util";
import { readBase } from "../../../../plugins/lifecycle/src/state";

const run = promisify(execFile);

async function git(cwd: string, ...args: string[]): Promise<string | undefined> {
  try {
    const { stdout } = await run("git", args, { cwd });
    return stdout.trim();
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
  const base = readBase(checkoutPath, primaryBranch);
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
