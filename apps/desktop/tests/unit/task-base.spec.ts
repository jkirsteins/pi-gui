import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, symlink, writeFile } from "node:fs/promises";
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
  await git(worktree, "add", ".");
  await git(worktree, "commit", "-m", "lifecycle");
  await git(primary, "branch", "jk");
  expect(await taskBaseRef(worktree)).toBe("jk");

  await git(primary, "update-ref", "refs/remotes/origin/jk", "HEAD");
  expect(await taskBaseRef(worktree)).toBe("origin/jk");

  await git(worktree, "rm", "openspec/lifecycle.json");
  await git(worktree, "commit", "-m", "drop lifecycle");
  await git(primary, "checkout", "--detach");
  expect(await taskBaseRef(worktree)).toBeUndefined();
});

async function makeRepo(): Promise<{ dir: string; primary: string; worktree: string }> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "task-base-")));
  const primary = join(dir, "primary");
  const worktree = join(dir, "linked");
  await mkdir(primary);
  await git(primary, "init", "-b", "main");
  await writeFile(join(primary, "README.md"), "x\n");
  await git(primary, "add", ".");
  await git(primary, "commit", "-m", "init");
  await git(primary, "worktree", "add", "-b", "pi/ship-it", worktree);
  return { dir, primary, worktree };
}

test("a lifecycle file that is not a small regular file is ignored", async () => {
  const { dir, worktree } = await makeRepo();
  const lifecycle = join(worktree, "openspec", "lifecycle.json");
  const folder = () => mkdir(join(worktree, "openspec"), { recursive: true });
  const commit = async (message: string) => {
    await git(worktree, "add", "-A");
    await git(worktree, "commit", "-m", message);
  };
  await mkdir(join(worktree, "openspec"));

  await symlink("/dev/zero", lifecycle);
  await commit("zero link");
  expect(await taskBaseRef(worktree)).toBe("main");
  await git(worktree, "rm", "-q", "openspec/lifecycle.json");
  await commit("drop");

  const target = join(dir, "target.json");
  await writeFile(target, '{"base":"jk"}\n');
  await folder();
  await symlink(target, lifecycle);
  await commit("file link");
  expect(await taskBaseRef(worktree)).toBe("main");
  await git(worktree, "rm", "-q", "openspec/lifecycle.json");
  await commit("drop");

  await folder();
  await writeFile(lifecycle, `{"base":"jk"}${" ".repeat(5000)}`);
  await commit("big file");
  expect(await taskBaseRef(worktree)).toBe("main");
  await git(worktree, "rm", "-q", "openspec/lifecycle.json");
  await commit("drop");

  const elsewhere = join(dir, "elsewhere");
  await mkdir(elsewhere);
  await writeFile(join(elsewhere, "lifecycle.json"), '{"base":"jk"}\n');
  await run("rm", ["-rf", join(worktree, "openspec")]);
  await symlink(elsewhere, join(worktree, "openspec"));
  await commit("folder link");
  expect(await taskBaseRef(worktree)).toBe("main");
  await git(worktree, "rm", "-q", "openspec");
  await commit("drop");

  await mkdir(join(worktree, "openspec"), { recursive: true });
  await writeFile(lifecycle, '{"base":"jk"}\n');
  expect(await taskBaseRef(worktree)).toBe("main");
});

test("the primary branch is found when the git folder is separate", async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "task-base-")));
  const primary = join(dir, "primary");
  const worktree = join(dir, "linked");
  await mkdir(primary);
  await mkdir(join(dir, "meta"));
  await git(primary, "init", "-b", "main", "--separate-git-dir", join(dir, "meta", "db"), primary);
  await writeFile(join(primary, "README.md"), "x\n");
  await git(primary, "add", ".");
  await git(primary, "commit", "-m", "init");
  await git(primary, "worktree", "add", "-b", "pi/ship-it", worktree);
  expect(await taskBaseRef(worktree)).toBe("main");
});

test("a tag with the same name does not replace the remote branch", async () => {
  const { primary, worktree } = await makeRepo();
  await mkdir(join(worktree, "openspec"));
  await writeFile(join(worktree, "openspec", "lifecycle.json"), '{"base":"jk"}\n');
  await git(worktree, "add", ".");
  await git(worktree, "commit", "-m", "lifecycle");
  await git(primary, "update-ref", "refs/remotes/origin/jk", "main");
  await git(worktree, "tag", "origin/jk");
  expect(await taskBaseRef(worktree)).toBe("refs/remotes/origin/jk");
});

test("a base without an exact branch gives no base", async () => {
  const { primary, worktree } = await makeRepo();
  await mkdir(join(worktree, "openspec"));
  const lifecycle = join(worktree, "openspec", "lifecycle.json");
  await writeFile(lifecycle, '{"base":"jk"}\n');
  await git(worktree, "add", ".");
  await git(worktree, "commit", "-m", "lifecycle");
  await git(worktree, "tag", "jk");
  expect(await taskBaseRef(worktree)).toBeUndefined();

  await git(primary, "update-ref", "refs/remotes/origin/jk", "main");
  await writeFile(lifecycle, '{"base":"jk^{commit}"}\n');
  await git(worktree, "commit", "-am", "expression");
  expect(await taskBaseRef(worktree)).toBeUndefined();
});
