---
id: TASK-461
title: >-
  Phone start memory: never evict a still-running start from the desktop's
  100-entry answer map
status: To Do
assignee: []
created_date: '2026-12-23T16:40:03Z'
updated_date: '2026-12-26T03:12:09Z'
labels: []
dependencies: []
parent_task_id: TASK-473
priority: low
type: enhancement
ordinal: 610000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #225 (OpenSpec change phone-start-thread-idempotent). apps/desktop/electron/remote/phone-start.ts keeps a bounded FIFO map of the 100 newest phone start ids -> answer or in-flight promise. The FIFO can evict an unresolved promise once 100 newer starts qualify. A later repeat of that id then launches a second start, while repeats already waiting on the original promise still get its answer. This is rare (100 starts during one worktree setup), but evicting only settled entries, or pinning in-flight ones, would close the gap.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A start id whose start is still running is never evicted from the desktop answer map, and a repeat of it never starts a second thread
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: pin-running-phone-starts

Attempt stopped after design approval, before build: the user dropped TASK-461 from the epic TASK-473 because that epic is about the UI feeling local and immediate, not failure edge cases. The work may still be wanted later. The approved design (change pin-running-phone-starts, not committed) was: a settled-id Set next to the answers map, so only settled answers count toward the 100 limit and running ones are never evicted.

Lifecycle task "Pin running phone starts" was dropped: user dropped it from the UI responsiveness epic: out of scope
<!-- SECTION:NOTES:END -->
