import assert from "node:assert/strict";
import { test } from "node:test";
import { STAGES, isStage, stageLabel, transitionError } from "../src/stages.ts";

test("the stages run from discuss to done in a fixed order", () => {
  assert.deepEqual([...STAGES], ["discuss", "design", "build", "pr", "review", "monitor", "done"]);
});

test("a task moves forward one stage at a time", () => {
  assert.equal(transitionError("discuss", "design"), undefined);
  assert.match(transitionError("discuss", "build") ?? "", /next stage is design/);
  assert.match(transitionError("design", "pr") ?? "", /next stage is build/);
});

test("a task can always go back to an earlier stage", () => {
  assert.equal(transitionError("build", "design"), undefined);
  assert.equal(transitionError("review", "discuss"), undefined);
});

test("the monitor stage is labelled Merge and keeps its id", () => {
  assert.deepEqual([...STAGES], ["discuss", "design", "build", "pr", "review", "monitor", "done"]);
  assert.equal(isStage("monitor"), true);
  assert.equal(isStage("merge"), false);
  assert.equal(stageLabel("monitor"), "Merge");
});
