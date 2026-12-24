import { expect, test } from "@playwright/test";
import { defaultNewProjectBaseFolder } from "../../electron/workspace/new-project";

test("the first-time default base folder", () => {
  expect(defaultNewProjectBaseFolder(["/a/x", "/b/y", "/b/z"], "/home/u")).toBe("/b");
  expect(defaultNewProjectBaseFolder(["/a/x", "/b/y"], "/home/u")).toBe("/a");
  expect(defaultNewProjectBaseFolder([], "/home/u")).toBe("/home/u/Projects");
});
