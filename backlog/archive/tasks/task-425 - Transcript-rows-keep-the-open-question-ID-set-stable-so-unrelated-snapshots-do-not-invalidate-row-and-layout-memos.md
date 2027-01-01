---
id: TASK-425
title: >-
  Transcript rows: keep the open-question ID set stable so unrelated snapshots
  do not invalidate row and layout memos
status: To Do
assignee: []
created_date: '2026-12-16T15:18:01Z'
updated_date: '2027-01-01T02:54:06Z'
labels: []
dependencies: []
parent_task_id: TASK-473
priority: low
type: enhancement
ordinal: 530000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from TASK-417 (PR #169, change inline-question-content).

`apps/desktop/src/features/conversation/hooks/use-timeline-rows.ts:27` allocates a fresh open-question ID set on every snapshot revision. That invalidates the selected transcript's row and viewport layout memos even when the question IDs and the transcript are unchanged, for example on unrelated extension status pushes. Keeping the same set object while the open question IDs are unchanged would restore the old hot-path shortcut. No user-visible slowdown was measured in review.

Related tasks: TASK-417.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A snapshot revision that leaves the open question IDs and the selected transcript unchanged keeps the same open-ID set and does not recompute the transcript rows or layout
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2027-01-01: closed without a change (user decision). The repeated calculation is still in the code, but it costs little: running the app's row and layout code in Node on made-up transcripts took a median of 0.08 ms at 200 rows, 0.37 ms at 1,000, 2.0 ms at 5,000 and 8.8 ms at 20,000, per state push. Pushes reach the window about 20 times a second at most while threads stream, and the visible rows are not re-rendered by it. Not measured: the app window itself, or how many rows real threads have. Reopen when a profile shows this calculation as a visible part of a lag, for example in a thread with 5,000 rows or more.
<!-- SECTION:NOTES:END -->
