import { expect, test } from "@playwright/test";
import { taskFilesLabel } from "../../src/features/task-summary/task-summary-model";

test("the files label says when the count is a lower bound", () => {
  expect(taskFilesLabel(1, true)).toBe("1 file");
  expect(taskFilesLabel(2, true)).toBe("2 files");
  expect(taskFilesLabel(2000, false)).toBe("More than 2000 files");
});
