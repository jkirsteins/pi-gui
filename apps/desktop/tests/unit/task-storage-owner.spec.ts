import { expect, test } from "@playwright/test";
import { taskStorageView } from "../../contracts/task-storage";
import { TaskStorageOwner } from "../../electron/platform/worktrees/task-storage-owner";

test("a task's size is the sum of its folders, and a change is told once", async () => {
  const sizes = new Map<string, number | undefined>([
    ["/d/worktrees/p/a", 3_000_000_000],
    ["/d/scratch/p/a", 2_500_000_000],
    ["/d/worktrees/p/b", 40_000_000],
    ["/d/scratch/p/b", undefined],
    ["/d/worktrees/p/c", undefined],
    ["/d/scratch/p/c", 1],
  ]);
  const read: string[] = [];
  let changes = 0;
  let tasks = ["a", "b", "c"].map((name) => ({
    path: `/d/worktrees/p/${name}`,
    folders: [`/d/worktrees/p/${name}`, `/d/scratch/p/${name}`],
  }));
  const owner = new TaskStorageOwner({
    tasks: () => tasks,
    read: async (folder) => {
      read.push(folder);
      return sizes.get(folder);
    },
    changed: () => {
      changes += 1;
    },
  });
  expect(owner.bytesFor("/d/worktrees/p/a")).toBeUndefined();

  await owner.tick();
  expect(owner.bytesFor("/d/worktrees/p/a")).toBe(5_500_000_000);
  // A scratch folder that cannot be read counts as nothing; a worktree that cannot be read has no size.
  expect(owner.bytesFor("/d/worktrees/p/b")).toBe(40_000_000);
  expect(owner.bytesFor("/d/worktrees/p/c")).toBeUndefined();
  expect(changes).toBe(1);
  expect(read).toHaveLength(6);

  // The same text again: nothing is told.
  sizes.set("/d/worktrees/p/a", 3_000_400_000);
  await owner.tick();
  expect(changes).toBe(1);

  sizes.set("/d/scratch/p/a", 9_000_000_000);
  await owner.tick();
  expect(owner.bytesFor("/d/worktrees/p/a")).toBe(12_000_400_000);
  expect(changes).toBe(2);

  // A task that is gone loses its size.
  tasks = tasks.slice(1);
  await owner.tick();
  expect(owner.bytesFor("/d/worktrees/p/a")).toBeUndefined();
  expect(changes).toBe(3);
});

test("the storage list has the measured tasks, largest first, the total and the tasks not measured", () => {
  const view = taskStorageView([
    { path: "/w/small", title: "Small fix", project: "pi-gui", bytes: 40_000_000 },
    { path: "/w/old", title: "Old task", project: "pi-gui", bytes: undefined },
    { path: "/w/big", title: "Phone project picker", project: "pi-gui", bytes: 155_000_000_000 },
    { path: "/w/mid", title: "Game icon", project: "ragetetris", bytes: 5_440_000_000 },
  ]);
  expect(view).toEqual({
    tasks: [
      { path: "/w/big", title: "Phone project picker", project: "pi-gui", size: "155 GB" },
      { path: "/w/mid", title: "Game icon", project: "ragetetris", size: "5.4 GB" },
      { path: "/w/small", title: "Small fix", project: "pi-gui", size: "40 MB" },
    ],
    total: "160 GB",
    notMeasured: [1],
  });
  expect(taskStorageView([])).toEqual({ tasks: [], total: "0 MB", notMeasured: [] });
});
