import { expect, test } from "@playwright/test";
import { splitStageTitle } from "../../src/features/threads/stage-title";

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
