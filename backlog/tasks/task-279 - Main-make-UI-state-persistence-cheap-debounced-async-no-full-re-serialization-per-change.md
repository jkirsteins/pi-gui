---
id: TASK-279
title: >-
  Main: make UI state persistence cheap (debounced, async, no full
  re-serialization per change)
status: To Do
assignee: []
created_date: '2026-12-09T17:21:04Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/electron/application/app-store.ts
  - TASK-246
parent_task_id: TASK-281
priority: high
type: enhancement
ordinal: 288000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lag probe (TASK-246) shows `ui-state.write` (DesktopAppStore.persistUiState, apps/desktop/electron/application/app-store.ts:4903) is the largest tagged cost in Electron main after TASK-147:
- About 45 ms of synchronous main-thread time per call, both before and after.
- 267 calls/h before (first 3.7 h of the before session), 1,156 calls/h after.
- 52 s/h of main time after, against 11 s/h before.

It serializes the whole persisted UI state each time: every composer draft by session, extension flags, compatibility maps and workbench templates. Many call sites `await this.persistUiState()` directly (app-store.ts lines 918, 1079, 1176, 1296, 1313, 1379 and others), bypassing the existing timer. Draft edits while typing are a likely trigger. That would tie typing to 45 ms main stalls.

Direction: route every caller through one debounced scheduler (for example 250-500 ms, flushed on quit). Do the write asynchronously with an atomic rename. Avoid re-serializing unchanged parts: keep the large maps (drafts by session) in separate files, or cache their JSON until they change. Find out why calls went up 4x after TASK-147.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Typing 50 characters in the composer causes at most 2 UI state writes, checked by a core test that counts writes
- [ ] #2 UI state written while the app runs is still restored after a restart, including drafts, checked by an existing or new restart test
- [ ] #3 A UI state write does no synchronous file I/O on the main thread
- [ ] #4 In a lag probe recording of the scripted workload, ui-state.write own time per hour is at least 10x lower than the current jk baseline
<!-- AC:END -->
