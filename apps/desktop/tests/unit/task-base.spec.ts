import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { taskBaseRef } from "../../electron/workbench/task-base";

const run = promisify(execFile);

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await run("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
  });
  return stdout.trim();
}

test("the base follows the lifecycle base and prefers the remote branch", async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "task-base-")));
  const primary = join(dir, "primary");
  const worktree = join(dir, "linked");
  await mkdir(primary);
  await git(primary, "init", "-b", "main");
  await writeFile(join(primary, "README.md"), "x\n");
  await git(primary, "add", ".");
  await git(primary, "commit", "-m", "init");
  await git(primary, "worktree", "add", "-b", "pi/ship-it", worktree);

  expect(await taskBaseRef(worktree)).toBe("main");

  await mkdir(join(worktree, "openspec"));
  await writeFile(join(worktree, "openspec", "lifecycle.json"), '{"base":"jk"}\n');
  expect(await taskBaseRef(worktree)).toBe("jk");

  await git(primary, "update-ref", "refs/remotes/origin/jk", "HEAD");
  expect(await taskBaseRef(worktree)).toBe("origin/jk");

  await run("rm", [join(worktree, "openspec", "lifecycle.json")]);
  await git(primary, "checkout", "--detach");
  expect(await taskBaseRef(worktree)).toBeUndefined();
});
