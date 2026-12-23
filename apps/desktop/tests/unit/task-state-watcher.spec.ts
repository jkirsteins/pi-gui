import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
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
