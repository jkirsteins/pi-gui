import assert from "node:assert/strict";
import { test } from "node:test";
import { editAllowed } from "../src/guard.ts";

const root = "/repo/wt";

test("before approval, code inside the worktree cannot be edited", () => {
  assert.equal(editAllowed("discuss", "/repo/wt/src/a.ts", root), false);
  assert.equal(editAllowed("design", "/repo/wt/package.json", root), false);
});

test("before approval, the spec, backlog and task state can be edited", () => {
  assert.equal(editAllowed("design", "/repo/wt/openspec/changes/x/proposal.md", root), true);
  assert.equal(editAllowed("design", "/repo/wt/backlog/tasks/task-1.md", root), true);
  assert.equal(editAllowed("discuss", "/repo/wt/.pi/task/notes.md", root), true);
});

test("a folder that merely starts with an allowed name is not allowed", () => {
  assert.equal(editAllowed("design", "/repo/wt/openspec-extra/a.ts", root), false);
});

test("scratch files outside the worktree are allowed, so spikes can run before design", () => {
  assert.equal(editAllowed("design", "/tmp/spike/a.ts", root), true);
});

test("from build onwards everything can be edited", () => {
  for (const stage of ["build", "pr", "review", "monitor", "done"] as const) {
    assert.equal(editAllowed(stage, "/repo/wt/src/a.ts", root), true, stage);
  }
});

test("the task state file can never be edited directly, at any stage", () => {
  for (const stage of ["discuss", "design", "build", "review", "done"] as const) {
    assert.equal(editAllowed(stage, "/repo/wt/.pi/task/state.json", root), false, stage);
  }
  assert.equal(editAllowed("design", "/repo/wt/.pi/task/review-log.md", root), true);
});

test("the worker record can never be edited directly, at any stage", () => {
  for (const stage of ["discuss", "design", "build", "review", "done"] as const) {
    assert.equal(editAllowed(stage, "/repo/wt/.pi/task/workers.json", root), false, stage);
  }
});
