import { expect, test } from "@playwright/test";
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  defaultNewProjectBaseFolder,
  ensureEmptyFolder,
} from "../../electron/workspace/new-project";

test("the first-time default base folder", () => {
  expect(defaultNewProjectBaseFolder(["/a/x", "/b/y", "/b/z"], "/home/u")).toBe("/b");
  expect(defaultNewProjectBaseFolder(["/a/x", "/b/y"], "/home/u")).toBe("/a");
  expect(defaultNewProjectBaseFolder([], "/home/u")).toBe("/home/u/Projects");
});

test("ensureEmptyFolder refuses a non-empty folder and leaves it unchanged", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "pi-gui-empty-"));
  const taken = join(tmp, "taken");
  await mkdir(taken);
  await writeFile(join(taken, "keep.txt"), "keep me");
  await expect(ensureEmptyFolder(taken)).rejects.toThrow("already exists and is not empty");
  expect(await readdir(taken)).toEqual(["keep.txt"]);
  expect(await readFile(join(taken, "keep.txt"), "utf8")).toBe("keep me");

  const nested = join(tmp, "a", "new");
  await ensureEmptyFolder(nested);
  expect((await stat(nested)).isDirectory()).toBe(true);
  expect(await readdir(nested)).toEqual([]);

  await ensureEmptyFolder(nested);
});
