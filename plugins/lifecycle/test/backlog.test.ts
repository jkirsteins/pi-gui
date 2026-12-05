import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { hasBacklog, setUpBacklog } from "../src/backlog.ts";
import type { Exec, ExecResult } from "../src/exec.ts";

const ok: ExecResult = { code: 0, stdout: "", stderr: "" };
function fake(answers: Record<string, Partial<ExecResult>>, calls: string[]): Exec {
  return async (cmd, args) => {
    const line = [cmd, ...args].join(" ");
    calls.push(line);
    const key = Object.keys(answers).find((k) => line.startsWith(k));
    return { ...ok, ...(key ? answers[key] : {}) };
  };
}
const folder = () => mkdtempSync(join(tmpdir(), "lifecycle-backlog-"));

test("a project has a backlog when one of Backlog.md's config files exists", () => {
  const dir = folder();
  assert.equal(hasBacklog(dir), false);
  mkdirSync(join(dir, "backlog"));
  writeFileSync(join(dir, "backlog", "config.yml"), "project_name: x\n");
  assert.equal(hasBacklog(dir), true);
  const other = folder();
  writeFileSync(join(other, "backlog.config.yml"), "project_name: x\n");
  assert.equal(hasBacklog(other), true);
});

test("setting up a backlog in a git repository initialises it, turns on auto-commit and commits only the backlog folder", async () => {
  const calls: string[] = [];
  const r = await setUpBacklog({ dir: "/repo", name: "my repo", git: true }, fake({}, calls));
  assert.deepEqual(r, { ok: true, failures: [] });
  assert.deepEqual(calls, [
    "backlog init my repo --defaults --integration-mode none",
    "backlog config set autoCommit true",
    "backlog config set remoteOperations false",
    "git add -- backlog",
    "git commit -m chore: set up Backlog.md -- backlog",
  ]);
});

test("setting up a backlog in a folder that is not a git repository skips git", async () => {
  const calls: string[] = [];
  const r = await setUpBacklog({ dir: "/notes", name: "notes", git: false }, fake({}, calls));
  assert.equal(r.ok, true);
  assert.deepEqual(calls, [
    "backlog init notes --defaults --integration-mode none --no-git",
    "backlog config set remoteOperations false",
  ]);
});

test("a failed initialisation is reported with the tool's output and nothing else runs", async () => {
  const calls: string[] = [];
  const r = await setUpBacklog(
    { dir: "/repo", name: "x", git: true },
    fake({ "backlog init": { code: 1, stderr: "backlog: command not found" } }, calls),
  );
  assert.equal(r.ok, false);
  assert.match(r.failures[0], /command not found/);
  assert.equal(calls.length, 1);
});

test("a commit that fails is reported but the backlog still counts as set up", async () => {
  const r = await setUpBacklog(
    { dir: "/repo", name: "x", git: true },
    fake({ "git commit": { code: 1, stderr: "nothing to commit" } }, []),
  );
  assert.equal(r.ok, true);
  assert.match(r.failures.join("\n"), /could not be committed/i);
});
