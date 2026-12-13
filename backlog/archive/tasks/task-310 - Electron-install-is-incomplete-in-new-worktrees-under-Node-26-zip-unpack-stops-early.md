---
id: TASK-310
title: >-
  Electron install is incomplete in new worktrees under Node 26 (zip unpack
  stops early)
status: Done
assignee: []
created_date: '2026-12-10T14:25:17Z'
updated_date: '2026-12-11T07:22:01Z'
labels:
  - desktop
  - tooling
  - testing
dependencies: []
references:
  - TASK-257
priority: high
type: bug
ordinal: 330000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-10 by the implementer of TASK-257 (epic TASK-281), in a fresh task worktree on macOS.

What happens: Electron's postinstall unpacks Electron from its downloaded zip. Under Node v26.4.0 the unpack exits early without an error and leaves an incomplete Electron: the `Frameworks` folder and `path.txt` are missing under node_modules/electron/dist. The app cannot launch, so every desktop end-to-end test fails in that worktree. Downloading the zip again gives the same result; the zip itself is fine.

Manual repair that worked: unpack the same cached Electron zip into node_modules/electron/dist with macOS `ditto -x -k <zip> <dist>` and write `path.txt` as the install script would. Only node_modules changes.

Impact: probably every new task worktree on this machine gets a broken Electron, including the leads the epic workflow starts, and each one loses time finding the cause.

Fix direction: find whether Node 26 broke the extract library Electron uses (extract-zip / yauzl) or a stream API it relies on; then pin a supported Node for the repo (engines / .nvmrc / packageManager), or add a check and repair step to worktree setup that fails loudly when Electron is incomplete.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 pnpm install in a new worktree on this machine yields a complete Electron that launches, or fails loudly naming the cause
- [x] #2 The repository states and enforces a Node version on which Electron installs correctly, or the install repairs itself
- [x] #3 A check detects an incomplete Electron (missing Frameworks or path.txt) before tests run
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: fix-electron-install-incomplete. Lead scan 2026-12-10: 77 of 83 task worktrees have a complete Electron, 6 are broken (stopped after 9-23 of ~256 files), so the failure is intermittent under Node 26.4.0. Root-cause spike running in the designer thread first, at the user's request.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed by PR #80 (merged as bcf15a20), OpenSpec change fix-electron-install-incomplete (spec openspec/specs/electron-install).

Root cause: Node 26.1+ (nodejs/node#62557) makes Readable resume/pause no-ops on destroyed streams. fd-slicer under yauzl 2.10.0 (used by extract-zip 2.0.1 in Electron 37's install.js) marks its stream destroyed while a chunk is buffered, so the unzip stalled and Node exited 0 mid-extract. pnpm's side-effects cache then stored that broken Electron under a node26 key and reused it in every new worktree; the "good" worktrees had been repaired by hand.

Fix: a pnpm override makes extract-zip use yauzl 3.4.0 (the unzip completes on any Node, and Electron gets a new cache key so the bad entry is skipped). scripts/check-electron-install.mjs runs as the root postinstall and in the desktop test helper; it fails loudly, naming the cause and the repair, when path.txt is missing or empty, the binary cannot start, or the version does not match. Tests in scripts/electron-install.test.mjs (in test:guards). Verified on macOS Node 26.4/22.24 and Linux Node 22; Windows unverified (no Actions on the fork).

Follow-ups: TASK-311, TASK-312, TASK-313, TASK-314.
<!-- SECTION:FINAL_SUMMARY:END -->
