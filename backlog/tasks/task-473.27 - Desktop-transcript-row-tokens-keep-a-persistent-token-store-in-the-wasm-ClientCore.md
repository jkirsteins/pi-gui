---
id: TASK-473.27
title: >-
  Desktop transcript row tokens: keep a persistent token store in the wasm
  ClientCore
status: Done
assignee: []
created_date: '2026-12-26T20:40:32Z'
updated_date: '2026-12-29T07:02:37Z'
labels:
  - desktop
  - architecture
dependencies: []
parent_task_id: TASK-473
priority: medium
ordinal: 693000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #270 (TASK-473.17, change shared-client-core, slice A of the shared client core). crates/pi-client-wasm/src/client.rs creates a temporary transcript for each desktop patch, and the renderer keeps its base in TypeScript. The native suite uses a persistent token store that the wasm class never feeds. This differs from the spec statement that the desktop core holds its row tokens. No behaviour regression was found. Make the wasm ClientCore hold the row tokens persistently so the window and the phone share one transcript store.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: remove-unused-window-row-store. Decided in the workflow thread: do not store row tokens in the wasm ClientCore. Instead remove the row store that only the native tests fill and correct the spec statement. Why: the tokens are only row numbers, so a store would add just a row count that the window already has, kept in two places. A stored list comes back when a feature needs the core itself to know the desktop's rows.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #301: https://github.com/jkirsteins/pi-gui/pull/301
<!-- SECTION:FINAL_SUMMARY:END -->
