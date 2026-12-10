---
id: TASK-310
title: >-
  Electron install is incomplete in new worktrees under Node 26 (zip unpack
  stops early)
status: In Progress
assignee: []
created_date: '2026-12-10T14:25:17Z'
updated_date: '2026-12-10T14:32:14Z'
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
- [ ] #1 pnpm install in a new worktree on this machine yields a complete Electron that launches, or fails loudly naming the cause
- [ ] #2 The repository states and enforces a Node version on which Electron installs correctly, or the install repairs itself
- [ ] #3 A check detects an incomplete Electron (missing Frameworks or path.txt) before tests run
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: fix-electron-install-incomplete. Lead scan 2026-12-10: 77 of 83 task worktrees have a complete Electron, 6 are broken (stopped after 9-23 of ~256 files), so the failure is intermittent under Node 26.4.0. Root-cause spike running in the designer thread first, at the user's request.
<!-- SECTION:NOTES:END -->
