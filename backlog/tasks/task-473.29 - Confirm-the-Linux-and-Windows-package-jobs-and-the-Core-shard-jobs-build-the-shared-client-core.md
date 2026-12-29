---
id: TASK-473.29
title: >-
  Confirm the Linux and Windows package jobs and the Core shard jobs build the
  shared client core
status: Done
assignee: []
created_date: '2026-12-26T20:40:47Z'
updated_date: '2026-12-29T15:04:12Z'
labels:
  - ci
  - desktop
dependencies: []
parent_task_id: TASK-473
priority: medium
ordinal: 695000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #270 (TASK-473.17, change shared-client-core, slice A of the shared client core). Building the desktop app now needs Rust and wasm-bindgen-cli. Only the four Fork CI jobs ran on the draft PR: Ubuntu pnpm check passed through build:shared. The Linux and Windows packaging jobs (the Windows path uses wasm-bindgen.exe) and the Core shard jobs did not run, so those end-to-end paths are unconfirmed. Run them and fix any failure.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Linux package, Windows package and four Core shard jobs are shown to build the shared client core on GitHub
- [x] #2 The packaged app check takes the expected pi version from the desktop app's own dependency, passes on a Mac package and fails on another pi version
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-29, change packaged-pi-version-check. Run https://github.com/jkirsteins/pi-gui/actions/runs/52506454569 on jk 8589fd971: all six jobs built the client core, all six ended red, and no failure points to the core. In scope now: the packaged app check still expects pi 1.8.0 after the upgrade to 1.12. Dropped: 'fix any failure' for the rest. Linux AppImage failure is TASK-543; the 125 Core test failures and the 20 minute limit are recorded in TASK-364. The Windows rerun was dropped because the user decided pi-gui becomes Mac only (TASK-544).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #306: https://github.com/jkirsteins/pi-gui/pull/306
<!-- SECTION:FINAL_SUMMARY:END -->
