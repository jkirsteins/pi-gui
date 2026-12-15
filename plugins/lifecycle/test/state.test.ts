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

test("task state is written to .pi-gui/bundled-plugins/lifecycle/state.json and kept out of git without a .gitignore", async () => {
  const dir = repo();
  writeState(dir, { stage: "discuss" });
  writeState(dir, { stage: "design" });
  const file = join(dir, ".pi-gui", "bundled-plugins", "lifecycle", "state.json");
  assert.equal(JSON.parse(readFileSync(file, "utf8")).stage, "design");
  assert.equal(existsSync(join(dir, ".pi")), false);
  const exclude = readFileSync(join(dir, ".git", "info", "exclude"), "utf8");
  assert.equal(
    exclude.split("\n").filter((l) => l === ".pi-gui/bundled-plugins/lifecycle/").length,
    1,
  );
  const status = await nodeExec("git", ["status", "--porcelain", "--untracked-files=all"], {
    cwd: dir,
  });
  assert.equal(status.stdout.trim(), "");
  assert.equal(existsSync(join(dir, ".gitignore")), false);
});

test("task files in the old .pi/task folder are moved to .pi-gui/bundled-plugins/lifecycle and kept out of git", async () => {
  const dir = repo();
  writeFileSync(join(dir, ".git", "info", "exclude"), ".pi/task/\n");
  const old = join(dir, ".pi", "task");
  mkdirSync(join(old, "approved", "c"), { recursive: true });
  writeFileSync(join(old, "state.json"), JSON.stringify({ stage: "review", taskName: "t" }));
  writeFileSync(join(old, "workers.json"), "{}");
  writeFileSync(join(old, "review-log.md"), "log\n");
  writeFileSync(join(old, "approved", "c", "a.md"), "a\n");
  assert.deepEqual(readState(dir), { stage: "review", taskName: "t" });
  const moved = join(dir, ".pi-gui", "bundled-plugins", "lifecycle");
  assert.equal(
    readFileSync(join(moved, "state.json"), "utf8"),
    JSON.stringify({ stage: "review", taskName: "t" }),
  );
  assert.equal(readFileSync(join(moved, "workers.json"), "utf8"), "{}");
  assert.equal(readFileSync(join(moved, "review-log.md"), "utf8"), "log\n");
  assert.equal(readFileSync(join(moved, "approved", "c", "a.md"), "utf8"), "a\n");
  assert.equal(existsSync(old), false);
  const status = await nodeExec("git", ["status", "--porcelain", "--untracked-files=all"], {
    cwd: dir,
  });
  assert.equal(status.code, 0);
  assert.equal(status.stdout.trim(), "");

  const other = repo();
  mkdirSync(join(other, ".pi", "task"), { recursive: true });
  writeFileSync(join(other, ".pi", "task", "notes.md"), "n\n");
  writeFileSync(join(other, ".pi", "task", "state.json"), JSON.stringify({ status: "draft" }));
  assert.equal(readState(other), undefined);
  assert.equal(existsSync(join(other, ".pi", "task", "notes.md")), true);
  assert.equal(existsSync(join(other, ".pi", "task", "state.json")), true);
  assert.equal(existsSync(join(other, ".pi-gui")), false);
});

function oldTask(dir: string): void {
  const old = join(dir, ".pi", "task");
  mkdirSync(old, { recursive: true });
  writeFileSync(join(old, "state.json"), JSON.stringify({ stage: "review", taskName: "t" }));
  writeFileSync(join(old, "review-log.md"), "log\n");
}

test("an old task stays readable and out of git while it cannot be moved", async () => {
  const expected = { stage: "review", taskName: "t" };
  if (process.getuid?.() !== 0) {
    const dir = repo();
    const exclude = join(dir, ".git", "info", "exclude");
    writeFileSync(exclude, ".pi/task/\n");
    oldTask(dir);
    chmodSync(exclude, 0o444);
    assert.deepEqual(readState(dir), expected);
    assert.equal(existsSync(join(dir, ".pi", "task", "state.json")), true);
    const blocked = await nodeExec("git", ["status", "--porcelain", "--untracked-files=all"], {
      cwd: dir,
    });
    assert.equal(blocked.code, 0);
    assert.equal(blocked.stdout.trim(), "");
    chmodSync(exclude, 0o644);
    assert.deepEqual(readState(dir), expected);
    const moved = join(dir, ".pi-gui", "bundled-plugins", "lifecycle");
    assert.equal(readFileSync(join(moved, "review-log.md"), "utf8"), "log\n");
    assert.equal(
      readFileSync(exclude, "utf8")
        .split("\n")
        .filter((l) => l === ".pi-gui/bundled-plugins/lifecycle/").length,
      1,
    );
    const done = await nodeExec("git", ["status", "--porcelain", "--untracked-files=all"], {
      cwd: dir,
    });
    assert.equal(done.code, 0);
    assert.equal(done.stdout.trim(), "");
  }
  const other = repo();
  oldTask(other);
  mkdirSync(join(other, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  assert.deepEqual(readState(other), expected);
  assert.deepEqual(readState(other), expected);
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
  writeFileSync(join(dir, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"), "{not json");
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

test("a recorded merge approval is saved and read back, and a malformed one is dropped", () => {
  const dir = repo();
  writeState(dir, { stage: "monitor", taskName: "ship", mergeApproval: { pr: 21, archive: true } });
  assert.deepEqual(readState(dir), {
    stage: "monitor",
    taskName: "ship",
    mergeApproval: { pr: 21, archive: true },
  });
  for (const bad of [{ pr: 0, archive: true }, { pr: 1.5, archive: false }, { pr: 3 }]) {
    writeFileSync(
      join(dir, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
      JSON.stringify({ stage: "monitor", mergeApproval: bad }),
    );
    assert.deepEqual(readState(dir), { stage: "monitor" });
  }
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
  mkdirSync(join(dir, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  writeFileSync(
    join(dir, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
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
