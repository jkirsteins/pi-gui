---
id: TASK-360.5
title: >-
  Desktop remote API: a paired phone sees and drives threads like one more
  window
status: Done
assignee: []
created_date: '2026-12-13T00:07:27Z'
updated_date: '2026-12-15T12:10:12Z'
labels:
  - remote
  - desktop
dependencies:
  - TASK-360.4
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 425000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The phone needs a compact, live view of the desktop and a narrow set of commands, validated as strictly as renderer IPC, so the desktop stays the only source of truth. The desktop already pushes state to each window as numbered changes with catch-up (openspec/specs/state-pushes) and keeps a separate view and session target per window (docs/architecture.md). A paired phone should become one more such view, not a parallel path.

Needs: the desktop bridge for transport (unit tests may use a fake transport) and the protocol crate's generated types. Cards and new threads are added by their own subtasks on top of this API.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A paired phone gets a full snapshot when it connects and numbered changes afterwards, and a phone that misses a change gets a new full snapshot, by the same rules as windows
- [ ] #2 The snapshot holds projects and their threads with title, status, lifecycle stage, backlog task and a needs-you mark, and leaves out what the MVP does not show
- [ ] #3 A phone can open a thread and receive its transcript newest page first, older pages on request, plus live streaming updates, and doing so never changes what a desktop window shows
- [ ] #4 A phone can send a message, steer or queue while a thread runs, and stop a thread; each command is validated like the matching IPC request, and an invalid one returns an error without side effects
- [ ] #5 A change made from the phone shows in desktop windows, and a change made on the desktop reaches the phone, within one push interval
- [ ] #6 Messages sent from a phone are marked in the desktop transcript as sent from that phone
- [ ] #7 Payload types come from the shared protocol crate, not hand-written copies
- [ ] #8 Unit and Electron end-to-end tests with a fake phone cover every criterion above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-14: TASK-360.7 (phone Rust core) defines the MVP thread-projection wire types in `crates/pi-remote-protocol`. That covers the snapshot of projects and threads, numbered changes, transcript pages, streaming entries, and the send/steer/queue/stop commands and their results. The shapes are documented in the crate README. Build the desktop side against those types. Adjust fields in this task's own change if the desktop needs it. Do not define a second copy. If TASK-360.7 has not merged when this task starts, coordinate with its lead, because both edit the protocol crate.

Decided by the user on 2026-12-14: a desktop pairs with exactly one phone. A room holds at most one desktop and one phone, and pairing a new phone replaces and revokes the old one. The desktop serves one phone view at a time.

OpenSpec change: desktop-remote-api
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #150: https://github.com/jkirsteins/pi-gui/pull/150
<!-- SECTION:FINAL_SUMMARY:END -->
