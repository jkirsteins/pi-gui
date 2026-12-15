---
id: TASK-392
title: 'Thread pause: retry pause saves that fail while the app quits'
status: To Do
assignee: []
created_date: '2026-12-15T10:28:41Z'
labels: []
dependencies: []
references:
  - openspec/changes/thread-pause
  - 'PR #143'
priority: medium
type: bug
ordinal: 473000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Thread pause (OpenSpec change `thread-pause`, PR #143) saves each paused tree to `thread-pauses.json` and each paused thread's queued messages under `thread-pause-queues/`. When a save fails, the app retries it during the quit flush, within the 5 s quit budget. The review of PR #143 (fix round 4, head 31450650) found that the quit flush checks for failed writes before it waits for the writes still in progress. So a write that fails for the first time during that wait is never retried, and the app exits normally anyway:
- a failed tree write means the threads come back unpaused after the restart;
- a failed queue write means a queued message is lost.

The reviewer reproduced both in real Electron by failing one disk write: `pause-review-quit-retry-tree.spec.ts` and `pause-review-quit-retry-queue.spec.ts` (scratch copies under `/tmp/thread-pause-review.q2nXfZ/round4/`, which may be gone). The trigger is rare: a transient disk failure during the second or so while the app quits. Before round 4 there was no retry at all.

The user chose to merge PR #143 with this known gap and fix it separately. Reviewer's finding (review log, pause-owner.ts:311): "Inspect failures from the initial drain before scheduling the retry and keep retry work inside that budget."

Related tasks: none.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A tree write that fails once during the quit flush is retried before exit, and after relaunch the tree is paused
- [ ] #2 A queue write that fails once during the quit flush is retried before exit, and after relaunch the message shows as queued once and reaches the model once on Resume
- [ ] #3 Retry work stays inside the existing 5 s quit flush budget
- [ ] #4 Regression tests reproduce both cases, fail on the code before the fix, and run under an existing thread-pause scenario check
<!-- AC:END -->
