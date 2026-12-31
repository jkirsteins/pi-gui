import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { formatDiskSize } from "../../contracts/disk-size";
import {
  APFS_UTIL,
  keepFolderTotal,
  parseFolderTotal,
  readFolderTotal,
} from "../../electron/platform/worktrees/folder-totals";

test("the folder total is read from the tool's physical size line", () => {
  expect(
    parseFolderTotal("flagged:\ndescendants: 20400\nphysical size: 81920000\ngen-count: 80715\n"),
  ).toBe(81_920_000);
  expect(parseFolderTotal("physical size: 0\n")).toBe(0);
  expect(parseFolderTotal("apfs.util: no such directory\n")).toBeUndefined();
  expect(parseFolderTotal("")).toBeUndefined();
});

test("keeping and reading a folder total runs the system tool, on macOS only", async () => {
  const calls: (readonly string[])[] = [];
  const run = async (file: string, args: readonly string[]) => {
    calls.push([file, ...args]);
    return args[0] === "-S" ? "x:\ndescendants: 3\nphysical size: 4096\ngen-count: 2\n" : "";
  };
  expect(await keepFolderTotal("/data/worktrees/p/t", { run, platform: "darwin" })).toBe(true);
  expect(await readFolderTotal("/data/worktrees/p/t", { run, platform: "darwin" })).toBe(4096);
  expect(calls).toEqual([
    [APFS_UTIL, "-M", "/data/worktrees/p/t"],
    [APFS_UTIL, "-S", "/data/worktrees/p/t"],
  ]);

  const failing = async () => {
    throw new Error("not an APFS volume");
  };
  expect(await keepFolderTotal("/x", { run: failing, platform: "darwin" })).toBe(false);
  expect(await readFolderTotal("/x", { run: failing, platform: "darwin" })).toBeUndefined();

  calls.length = 0;
  expect(await keepFolderTotal("/x", { run, platform: "linux" })).toBe(false);
  expect(await readFolderTotal("/x", { run, platform: "linux" })).toBeUndefined();
  expect(calls).toEqual([]);
});

test("the file system keeps a running total for a folder marked while it is empty", async () => {
  test.skip(process.platform !== "darwin", "the running total is an APFS feature");
  const root = realpathSync(mkdtempSync(join(tmpdir(), "folder-totals-")));
  try {
    const folder = join(root, "task");
    mkdirSync(folder);
    expect(await keepFolderTotal(folder)).toBe(true);
    expect(await readFolderTotal(folder)).toBe(0);
    mkdirSync(join(folder, "deep", "er"), { recursive: true });
    writeFileSync(join(folder, "deep", "er", "three.bin"), Buffer.alloc(3 * 1024 * 1024, 7));
    await expect.poll(() => readFolderTotal(folder)).toBe(3 * 1024 * 1024);
    rmSync(join(folder, "deep"), { recursive: true });
    await expect.poll(() => readFolderTotal(folder)).toBe(0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a disk size is shown in MB below 1 GB, with one decimal below 10 GB, else in whole GB", () => {
  expect(formatDiskSize(0)).toBe("0 MB");
  expect(formatDiskSize(4_200_000)).toBe("4 MB");
  expect(formatDiskSize(420_000_000)).toBe("420 MB");
  expect(formatDiskSize(999_999_999)).toBe("1.0 GB");
  expect(formatDiskSize(5_440_000_000)).toBe("5.4 GB");
  expect(formatDiskSize(9_960_000_000)).toBe("10 GB");
  expect(formatDiskSize(38_679_068_000)).toBe("39 GB");
});
