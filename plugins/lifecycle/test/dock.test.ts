import assert from "node:assert/strict";
import { test } from "node:test";
import { dockText, setDockStage, setDockWarning } from "../src/dock.ts";

test("the status line shows the stage when nothing is wrong", () => {
  setDockStage("s1", "Stage: Build");
  assert.equal(dockText("s1"), "Stage: Build");
});

test("a warning is put in front of the stage, so it is the first thing in the status line", () => {
  setDockStage("s2", "Stage: Build");
  setDockWarning("s2", "WARNING: extra usage is being billed");
  assert.equal(dockText("s2"), "WARNING: extra usage is being billed | Stage: Build");
});

test("a warning shows even when the thread has no stage", () => {
  setDockWarning("s3", "WARNING: extra usage is being billed");
  assert.equal(dockText("s3"), "WARNING: extra usage is being billed");
});

test("clearing the warning leaves the stage, and threads do not share state", () => {
  setDockStage("s4", "Stage: Review");
  setDockWarning("s4", "WARNING: x");
  setDockWarning("s4", undefined);
  assert.equal(dockText("s4"), "Stage: Review");
  assert.equal(dockText("another-thread"), undefined);
});
