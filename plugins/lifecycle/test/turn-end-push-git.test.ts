import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { nodeExec } from "../src/exec.ts";
import { turnEndPush } from "../src/turn-end-push.ts";

const ID = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"];
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...ID, ...args], { cwd, stdio: "pipe", encoding: "utf8" }).trim();
const temp = (name: string) => realpathSync(mkdtempSync(join(tmpdir(), `${name}-`)));

/** A bare remote, a primary checkout on `jk` and a fake `gh` that lists no pull requests. */
function setUp(options: { hook?: string } = {}) {
  const base = temp("turn-end-git");
  const remote = join(base, "remote.git");
  const primary = join(base, "primary");
  git(base, "init", "-q", "--bare", "-b", "jk", remote);
  mkdirSync(primary);
  git(primary, "init", "-q", "-b", "jk");
  writeFileSync(join(primary, "README.md"), "x\n");
  writeFileSync(join(primary, ".gitignore"), "*.log\n");
  git(primary, "add", ".");
  git(primary, "commit", "-q", "-m", "init");
  git(primary, "remote", "add", "origin", remote);
  git(primary, "push", "-q", "-u", "origin", "jk");
  if (options.hook) {
    writeFileSync(join(remote, "hooks", "pre-receive"), options.hook);
    chmodSync(join(remote, "hooks", "pre-receive"), 0o755);
  }
  const bin = join(base, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), "#!/bin/sh\necho '[]'\n");
  chmodSync(join(bin, "gh"), 0o755);
  process.env.PATH = `${bin}${delimiter}${process.env.PATH}`;
  const exclude = join(primary, ".git", "info", "exclude");
  writeFileSync(exclude, `${readFileSync(exclude, "utf8")}.pi/task/\n`);
  const worktree = (name: string) => {
    const wt = join(base, name);
    git(primary, "worktree", "add", "-q", wt, "-b", `pi/${name}`);
    return wt;
  };
  const turnEnd = (wt: string, role = "implementer") =>
    turnEndPush({
      exec: nodeExec,
      worktree: wt,
      primary,
      role,
      title: "Implementer: ship",
      sessionId: "sess-1",
    });
  const remoteHead = (branch: string) =>
    git(base, "--git-dir", remote, "rev-parse", `refs/heads/${branch}`);
  return { base, remote, primary, worktree, turnEnd, remoteHead };
}

test("a worktree's uncommitted work is committed without ignored files and pushed", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  const before = git(wt, "rev-parse", "HEAD");
  writeFileSync(join(wt, "new.txt"), "n\n");
  writeFileSync(join(wt, "README.md"), "changed\n");
  writeFileSync(join(wt, "debug.log"), "ignored\n");
  mkdirSync(join(wt, ".pi", "task"), { recursive: true });
  writeFileSync(join(wt, ".pi", "task", "state.json"), "{}\n");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(git(wt, "rev-list", "--count", `${before}..HEAD`), "1");
  assert.deepEqual(git(wt, "show", "--name-only", "--format=", "HEAD").split("\n").sort(), [
    "README.md",
    "new.txt",
  ]);
  assert.equal(t.remoteHead("pi/task"), git(wt, "rev-parse", "HEAD"));
});

test("a lead's or reviewer's turn end pushes existing commits and commits nothing", async () => {
  for (const role of ["lead", "reviewer"]) {
    const t = setUp();
    const wt = t.worktree(`task-${role}`);
    writeFileSync(join(wt, "kept.txt"), "k\n");
    git(wt, "add", ".");
    git(wt, "commit", "-q", "-m", "work");
    const head = git(wt, "rev-parse", "HEAD");
    writeFileSync(join(wt, "README.md"), "changed\n");
    writeFileSync(join(wt, "loose.txt"), "l\n");
    const result = await t.turnEnd(wt, role);
    assert.equal(result.report, undefined, role);
    assert.equal(t.remoteHead(`pi/task-${role}`), head, role);
    assert.equal(git(wt, "rev-parse", "HEAD"), head, role);
    assert.equal(git(wt, "status", "--porcelain"), "M README.md\n?? loose.txt", role);
  }
});

test("a branch's first push sets its upstream", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  writeFileSync(join(wt, "a.txt"), "a\n");
  git(wt, "add", ".");
  git(wt, "commit", "-q", "-m", "a");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(t.remoteHead("pi/task"), git(wt, "rev-parse", "HEAD"));
  assert.equal(git(wt, "rev-parse", "--abbrev-ref", "@{u}"), "origin/pi/task");
});

test("the primary checkout's ahead commits are all pushed, backlog or not", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  mkdirSync(join(t.primary, "backlog"));
  writeFileSync(join(t.primary, "backlog", "task-1.md"), "t\n");
  git(t.primary, "add", ".");
  git(t.primary, "commit", "-q", "-m", "Update task");
  writeFileSync(join(t.primary, "src.ts"), "s\n");
  git(t.primary, "add", ".");
  git(t.primary, "commit", "-q", "-m", "code");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(t.remoteHead("jk"), git(t.primary, "rev-parse", "HEAD"));
});

test("the primary checkout's uncommitted changes are never committed", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  writeFileSync(join(t.primary, "README.md"), "changed\n");
  writeFileSync(join(t.primary, "staged.txt"), "s\n");
  git(t.primary, "add", "staged.txt");
  writeFileSync(join(t.primary, "untracked.txt"), "u\n");
  const head = git(t.primary, "rev-parse", "HEAD");
  const status = git(t.primary, "status", "--porcelain");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(git(t.primary, "rev-parse", "HEAD"), head);
  assert.equal(git(t.primary, "status", "--porcelain"), status);
  assert.equal(t.remoteHead("jk"), head);
});

test("a rejected push keeps the local commits and reports thread, repository, branch, remote and git's output", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  const other = join(t.base, "other");
  git(t.base, "clone", "-q", t.remote, other);
  writeFileSync(join(other, "theirs.txt"), "t\n");
  git(other, "add", ".");
  git(other, "commit", "-q", "-m", "theirs");
  git(other, "push", "-q", "origin", "jk");
  const remoteBefore = t.remoteHead("jk");
  writeFileSync(join(t.primary, "mine.txt"), "m\n");
  git(t.primary, "add", ".");
  git(t.primary, "commit", "-q", "-m", "mine");
  const head = git(t.primary, "rev-parse", "HEAD");
  const result = await t.turnEnd(wt);
  assert.equal(git(t.primary, "rev-parse", "HEAD"), head);
  assert.equal(t.remoteHead("jk"), remoteBefore);
  const report = result.report ?? "";
  for (const part of [
    "Implementer: ship",
    "sess-1",
    t.primary,
    "the primary checkout",
    "Branch: jk",
    "remote: origin",
    "Commits not on the remote: 1",
    "rejected",
  ]) {
    assert.ok(report.includes(part), `${part}\n${report}`);
  }
  assert.ok(existsSync(join(t.primary, ".git", "pi-lifecycle", "push-holds.json")));
});

test("two threads settling at once push the primary checkout once and report nothing", async () => {
  const t = setUp({ hook: "#!/bin/sh\nsleep 1\nexit 0\n" });
  const first = t.worktree("one");
  const second = t.worktree("two");
  writeFileSync(join(t.primary, "backlog.md"), "b\n");
  git(t.primary, "add", ".");
  git(t.primary, "commit", "-q", "-m", "Update task");
  const results = await Promise.all([t.turnEnd(first, "lead"), t.turnEnd(second, "lead")]);
  assert.deepEqual(
    results.map((r) => r.report),
    [undefined, undefined],
  );
  assert.equal(t.remoteHead("jk"), git(t.primary, "rev-parse", "HEAD"));
});
