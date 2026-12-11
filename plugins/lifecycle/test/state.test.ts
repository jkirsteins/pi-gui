import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { nodeExec } from "../src/exec.ts";
import { findCheckout, planPath, readBase, readState, taskDir, writeState } from "../src/state.ts";

function repo(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-state-")));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "main");
  writeFileSync(join(dir, "README.md"), "x\n");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "init");
  return dir;
}

test("the primary checkout is not a task worktree", async () => {
  const dir = repo();
  assert.deepEqual(await findCheckout(dir, nodeExec), {
    root: dir,
    primary: dir,
    isTaskWorktree: false,
  });
});

test("a git worktree is a task worktree and knows its primary checkout", async () => {
  const dir = repo();
  const wt = `${dir}-wt`;
  execFileSync("git", ["worktree", "add", "-q", wt, "-b", "pi/x"], { cwd: dir, stdio: "pipe" });
  assert.deepEqual(await findCheckout(join(wt), nodeExec), {
    root: wt,
    primary: dir,
    isTaskWorktree: true,
  });
});

test("a folder that is not in a git repository has no checkout", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-nogit-")));
  assert.equal(await findCheckout(dir, nodeExec), undefined);
});

test("task state round-trips and is absent before it is written", () => {
  const dir = repo();
  assert.equal(readState(dir), undefined);
  writeState(dir, { stage: "design", taskName: "bump pi", change: "bump-pi" });
  assert.deepEqual(readState(dir), { stage: "design", taskName: "bump pi", change: "bump-pi" });
});

test("task state is kept out of git, and the ignore rule is added once", async () => {
  const dir = repo();
  writeState(dir, { stage: "discuss" });
  writeState(dir, { stage: "design" });
  const exclude = readFileSync(join(dir, ".git", "info", "exclude"), "utf8");
  assert.equal(exclude.split("\n").filter((l) => l === ".pi/task/").length, 1);
  const status = await nodeExec("git", ["status", "--porcelain"], { cwd: dir });
  assert.equal(status.stdout.trim(), "");
});

test("task state written in a worktree is ignored through the shared git folder", async () => {
  const dir = repo();
  const wt = `${dir}-wt2`;
  execFileSync("git", ["worktree", "add", "-q", wt, "-b", "pi/y"], { cwd: dir, stdio: "pipe" });
  writeState(wt, { stage: "discuss" });
  const status = await nodeExec("git", ["status", "--porcelain"], { cwd: wt });
  assert.equal(status.stdout.trim(), "");
});

test("unreadable task state counts as absent", () => {
  const dir = repo();
  writeState(dir, { stage: "discuss" });
  writeFileSync(join(dir, ".pi", "task", "state.json"), "{not json");
  assert.equal(readState(dir), undefined);
});

test("the pull request base comes from the repository's lifecycle file when it has one", () => {
  const dir = repo();
  assert.equal(readBase(dir, "main"), "main");
  mkdirSync(join(dir, "openspec"), { recursive: true });
  writeFileSync(join(dir, "openspec", "lifecycle.json"), '{"base": "jk"}');
  assert.equal(readBase(dir, "main"), "jk");
});

test("a detached primary checkout gives no base instead of the word HEAD", () => {
  const dir = repo();
  assert.equal(readBase(dir, "HEAD"), undefined);
  assert.equal(readBase(dir, ""), undefined);
});

test("a state file can carry the fingerprint of the approved spec", () => {
  const dir = repo();
  writeState(dir, { stage: "build", change: "c1", approvedSpec: "abc123" });
  assert.equal(readState(dir)?.approvedSpec, "abc123");
});

test("a task kept open after the archive offer is remembered in the state", () => {
  const dir = repo();
  writeState(dir, { stage: "done", taskName: "bump pi", archiveOffer: "kept" });
  assert.deepEqual(readState(dir), { stage: "done", taskName: "bump pi", archiveOffer: "kept" });
});

test("the ending reason is saved and read back", () => {
  const dir = repo();
  writeState(dir, { stage: "done", outcome: "closed", reason: "fixed elsewhere" });
  assert.deepEqual(readState(dir), { stage: "done", outcome: "closed", reason: "fixed elsewhere" });
});

test("the completed and closed outcomes are saved and read back", () => {
  const dir = repo();
  writeState(dir, { stage: "done", taskName: "look", outcome: "completed" });
  assert.deepEqual(readState(dir), { stage: "done", taskName: "look", outcome: "completed" });
  writeState(dir, { stage: "done", taskName: "drop it", outcome: "closed" });
  assert.deepEqual(readState(dir), { stage: "done", taskName: "drop it", outcome: "closed" });
  mkdirSync(join(dir, ".pi", "task"), { recursive: true });
  writeFileSync(
    join(dir, ".pi", "task", "state.json"),
    JSON.stringify({ stage: "done", outcome: "abandoned" }),
  );
  assert.deepEqual(readState(dir), { stage: "done" });
});

test("a task's kind is saved and read back, and anything but plan reads as Spec", () => {
  const dir = repo();
  writeState(dir, { stage: "design", kind: "plan" });
  assert.equal(readState(dir)?.kind, "plan");
  assert.equal(planPath(dir), join(taskDir(dir), "plan.md"));
  const saved = {
    stage: "design",
    taskName: "Greeting",
    backlogTask: "TASK-9",
    change: "greeting",
  };
  for (const extra of [{}, { kind: "banana" }]) {
    writeFileSync(join(taskDir(dir), "state.json"), JSON.stringify({ ...saved, ...extra }));
    assert.deepEqual(readState(dir), saved, JSON.stringify(extra));
  }
});
