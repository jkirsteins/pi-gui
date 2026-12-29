import assert from "node:assert/strict";
import { test } from "node:test";
import { scratchDirOf, scratchLine } from "../src/scratch.ts";

test("an app worktree has a scratch folder next to the worktrees folder, other checkouts have none", () => {
  assert.equal(
    scratchDirOf("/Users/me/Library/Application Support/pi/worktrees/pi-gui/fix-it-12ab34"),
    "/Users/me/Library/Application Support/pi/scratch/pi-gui/fix-it-12ab34",
  );
  assert.equal(scratchDirOf("/Users/me/Projects/pi-gui"), undefined);
  assert.equal(scratchDirOf("/Users/me/worktrees/pi-gui"), undefined);
  assert.equal(scratchDirOf("/worktrees/pi-gui/fix-it"), "/scratch/pi-gui/fix-it");
});

test("Task state names the scratch folder of an app worktree and says the app deletes it", () => {
  assert.equal(
    scratchLine("/data/pi/worktrees/pi-gui/fix-it"),
    "- Scratch folder: /data/pi/scratch/pi-gui/fix-it (for spikes, clones and temporary files; pi-gui deletes it with the worktree)",
  );
  assert.equal(scratchLine("/Users/me/Projects/pi-gui"), undefined);
});
