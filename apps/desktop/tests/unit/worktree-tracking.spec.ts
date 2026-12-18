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
    join(dir, "blocker", "tracked-worktrees.json"),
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
