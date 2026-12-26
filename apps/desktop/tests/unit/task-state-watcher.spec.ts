import { watch } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { readState, taskDir, writeState } from "../../../../plugins/lifecycle/src/state";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { TaskStateWatcher } from "../../electron/workbench/task-state-watcher";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("the watcher reports a state file created in folders that did not exist", async () => {
  const root = await mkdtemp(join(tmpdir(), "task-state-watcher-"));
  const reports: string[] = [];
  const watcher = new TaskStateWatcher((changed) => reports.push(changed));
  try {
    watcher.sync([root]);
    const folder = join(root, ".pi-gui", "bundled-plugins", "lifecycle");
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "state.json"), "{}");
    await expect.poll(() => reports.length, { timeout: 10_000 }).toBeGreaterThan(0);
    expect(reports.every((changed) => changed === root)).toBe(true);

    await pause(300);
    const before = reports.length;
    await writeFile(join(folder, "state.json"), '{"stage":"discuss"}');
    await expect.poll(() => reports.length, { timeout: 10_000 }).toBeGreaterThan(before);

    watcher.sync([]);
    await pause(300);
    const after = reports.length;
    await writeFile(join(folder, "state.json"), '{"stage":"design"}');
    await pause(500);
    expect(reports.length).toBe(after);
  } finally {
    watcher.dispose();
  }
});

test("the watcher reports a write to the old task folder the lifecycle falls back to", async () => {
  const root = await mkdtemp(join(tmpdir(), "task-state-watcher-legacy-"));
  const oldFolder = join(root, ".pi", "task");
  const newFolder = join(root, ".pi-gui", "bundled-plugins", "lifecycle");
  await mkdir(oldFolder, { recursive: true });
  await mkdir(newFolder, { recursive: true });
  await writeFile(join(oldFolder, "state.json"), JSON.stringify({ stage: "discuss" }));
  await writeFile(join(newFolder, "review-log.md"), "log");
  const reports: string[] = [];
  const watcher = new TaskStateWatcher((changed) => reports.push(changed));
  try {
    watcher.sync([root]);
    await pause(300);
    const before = reports.length;
    writeState(root, { stage: "discuss", understanding: "Updated legacy state" });
    expect(taskDir(root).endsWith(join(".pi", "task"))).toBe(true);
    expect(readState(root)?.understanding).toBe("Updated legacy state");
    await expect.poll(() => reports.length, { timeout: 10_000 }).toBeGreaterThan(before);
    expect(reports.every((changed) => changed === root)).toBe(true);
  } finally {
    watcher.dispose();
  }
});

test("an idle watcher opens each watch once, also where the old task folder does not exist", async () => {
  const root = await mkdtemp(join(tmpdir(), "task-state-watcher-idle-"));
  const taskFolder = join(root, ".pi-gui", "bundled-plugins", "lifecycle");
  await mkdir(taskFolder, { recursive: true });
  const opened: string[] = [];
  const watcher = new TaskStateWatcher(
    () => undefined,
    (folder, listener) => {
      opened.push(folder);
      return watch(folder, listener);
    },
  );
  try {
    watcher.sync([root]);
    // Long enough for three rechecks.
    await pause(1_700);
    expect([...opened].sort()).toEqual([root, taskFolder].sort());
  } finally {
    watcher.dispose();
  }
});
