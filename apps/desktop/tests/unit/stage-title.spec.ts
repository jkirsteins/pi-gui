import { expect, test } from "@playwright/test";
import type { PullRequestRecord, PullRequestState } from "../../contracts/pull-requests";
import { shownStage, splitStageTitle } from "../../contracts/stage-title";

test("a lead thread's stage tag is split from its title", () => {
  expect(splitStageTitle("[Build] check-specs command")).toEqual({
    stage: "Build",
    title: "check-specs command",
  });
  expect(splitStageTitle("[Done] check-specs command")).toEqual({
    stage: "Done",
    title: "check-specs command",
  });
});

test("ready tag is split off the title", () => {
  expect(splitStageTitle("[Ready] Ship it")).toEqual({ stage: "Ready", title: "Ship it" });
});

test("merged tag is split off the title", () => {
  expect(splitStageTitle("[Merged] Land it")).toEqual({ stage: "Merged", title: "Land it" });
  expect(splitStageTitle("[Merged] TASK-9: Land it")).toEqual({
    stage: "Merged",
    backlogTask: "TASK-9",
    title: "Land it",
  });
});

test("merge and old monitor tags are split off as merge", () => {
  expect(splitStageTitle("[Merge] Ship it")).toEqual({ stage: "Merge", title: "Ship it" });
  expect(splitStageTitle("[Monitor] Ship it")).toEqual({ stage: "Merge", title: "Ship it" });
  expect(splitStageTitle("[Monitor] TASK-9: Ship it")).toEqual({
    stage: "Merge",
    backlogTask: "TASK-9",
    title: "Ship it",
  });
});

test("closed tag is split off the title", () => {
  expect(splitStageTitle("[Closed] Drop it")).toEqual({ stage: "Closed", title: "Drop it" });
  expect(splitStageTitle("[Closed] TASK-9: Drop it")).toEqual({
    stage: "Closed",
    backlogTask: "TASK-9",
    title: "Drop it",
  });
});

test("titles without a known stage tag are left alone", () => {
  for (const title of [
    "Reviewer: bump pi",
    "[WIP] something",
    "[Done]",
    "Fix [Done] parsing",
    "",
  ]) {
    expect(splitStageTitle(title)).toEqual({ title });
  }
});

test("backlog task ids are split out of lead, worker and plain titles", () => {
  expect(splitStageTitle("[Build] TASK-77: Fix pnpm check on jk")).toEqual({
    stage: "Build",
    backlogTask: "TASK-77",
    title: "Fix pnpm check on jk",
  });
  expect(splitStageTitle("Implementer: TASK-87.1: Fix x")).toEqual({
    backlogTask: "TASK-87.1",
    title: "Implementer: Fix x",
  });
  expect(splitStageTitle("TASK-5: Plain")).toEqual({ backlogTask: "TASK-5", title: "Plain" });
  expect(splitStageTitle("Fix TASK-77 later")).toEqual({ title: "Fix TASK-77 later" });
  expect(splitStageTitle("[Build] check-specs command")).toEqual({
    stage: "Build",
    title: "check-specs command",
  });
  expect(splitStageTitle("Implementer: Fix x")).toEqual({ title: "Implementer: Fix x" });
});

test("ci tag is split off as merge", () => {
  expect(splitStageTitle("[CI] Ship it")).toEqual({
    stage: "Merge",
    ciPending: true,
    title: "Ship it",
  });
  expect(splitStageTitle("[CI] TASK-9: Ship it")).toEqual({
    stage: "Merge",
    ciPending: true,
    backlogTask: "TASK-9",
    title: "Ship it",
  });
  expect(splitStageTitle("[Merge] Ship it")).toEqual({ stage: "Merge", title: "Ship it" });
  expect(splitStageTitle("[CIX] Ship it")).toEqual({ title: "[CIX] Ship it" });
});

test("a merged pull request shows the merged stage", () => {
  const pr = (state: PullRequestState): PullRequestRecord => ({
    url: "https://github.com/acme/widgets/pull/1",
    repository: "acme/widgets",
    number: 1,
    state,
  });
  for (const stage of ["Merge", "Ready", "Review"] as const) {
    expect(shownStage(stage, [pr("merged")])).toBe("Merged");
  }
  expect(shownStage("Merge", [pr("closed"), pr("merged")])).toBe("Merged");
  expect(shownStage("Merge", [pr("merged"), pr("closed")])).toBe("Merged");
  expect(shownStage("Merge", undefined)).toBe("Merge");
  expect(shownStage("Merge", [])).toBe("Merge");
  for (const state of ["open", "draft", "closed"] as const) {
    expect(shownStage("Merge", [pr(state)])).toBe("Merge");
  }
  for (const stage of ["Done", "Merged", "Closed"] as const) {
    expect(shownStage(stage, [pr("merged")])).toBe(stage);
  }
  expect(shownStage(undefined, [pr("merged")])).toBeUndefined();
});

test("a task in the merge queue shows the stage Queued until it is finished", () => {
  expect(shownStage("Ready", [], true)).toBe("Queued");
  expect(shownStage("Merge", undefined, true)).toBe("Queued");
  expect(shownStage("Ready", [], false)).toBe("Ready");
  expect(shownStage("Ready", [])).toBe("Ready");
  expect(shownStage("Merged", [], true)).toBe("Merged");
  expect(shownStage(undefined, [], true)).toBeUndefined();
  expect(
    shownStage(
      "Ready",
      [{ url: "https://github.com/a/b/pull/1", repository: "a/b", number: 1, state: "merged" }],
      true,
    ),
  ).toBe("Merged");
});
