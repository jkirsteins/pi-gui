import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  WorktreeTracker,
  type TrackedWorktree,
} from "../../electron/platform/worktrees/worktree-tracking";

test("a retirement that cannot be saved removes nothing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "worktree-tracking-"));
  writeFileSync(join(dir, "blocker"), "a regular file, so every save fails with ENOTDIR\n");
  const removed: TrackedWorktree[] = [];
  const tracker = new WorktreeTracker(
    join(dir, "blocker"),
    async (worktree) => {
      removed.push(worktree);
    },
    () => undefined,
  );
  const owner = { workspaceId: "ws", sessionId: "thread" };
  await tracker.record({
    path: join(dir, "worktree"),
    branchName: "pi/x-abc123",
    projectPath: join(dir, "project"),
    owner,
  });
  tracker.retire(owner);
  await tracker.idle();
  expect(removed).toEqual([]);
  expect(tracker.retiredWorktrees().size).toBe(0);
});

test("a record keeps whether its folders keep a running total, and live lists the worktrees not retired", async () => {
  const dir = mkdtempSync(join(tmpdir(), "worktree-tracking-"));
  const make = () =>
    new WorktreeTracker(
      dir,
      async () => undefined,
      () => undefined,
    );
  const tracker = make();
  const first = { workspaceId: "a", sessionId: "one" };
  const second = { workspaceId: "b", sessionId: "two" };
  await tracker.record({
    path: join(dir, "a"),
    branchName: "pi/a",
    projectPath: join(dir, "project"),
    owner: first,
    totalsKept: true,
  });
  await tracker.record({
    path: join(dir, "b"),
    branchName: "pi/b",
    projectPath: join(dir, "project"),
    owner: second,
  });
  const again = make();
  await again.load();
  expect(again.live().map((entry) => [entry.path, entry.totalsKept])).toEqual([
    [join(dir, "a"), true],
    [join(dir, "b"), undefined],
  ]);
  again.retire(first);
  await again.idle();
  expect(again.live().map((entry) => entry.path)).toEqual([join(dir, "b")]);
});
