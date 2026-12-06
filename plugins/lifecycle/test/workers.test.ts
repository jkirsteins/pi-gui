import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readWorkers, writeWorkers, type Workers } from "../src/workers.ts";

test("the worker record round-trips and stays out of git", () => {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-workers-")));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, stdio: "pipe" }).toString();
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/x");

  assert.deepEqual(readWorkers(wt), {});
  const workers: Workers = {
    implementer: { sessionId: "s1", threadId: "t1", createdAt: "2026-12-06T00:00:00.000Z" },
    reviewer: { sessionId: "s2", threadId: "t2", createdAt: "2026-12-06T00:01:00.000Z" },
  };
  writeWorkers(wt, workers);
  assert.deepEqual(readWorkers(wt), workers);
  assert.equal(git(wt, "status", "--porcelain", "--untracked-files=all").trim(), "");
});
