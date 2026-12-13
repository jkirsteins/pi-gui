---
id: TASK-307
title: Tighten the recap card and pull request push tests
status: To Do
assignee: []
created_date: '2026-12-10T13:18:49Z'
updated_date: '2026-12-13T17:35:49Z'
labels:
  - lifecycle
  - desktop
  - tests
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/73
priority: low
type: task
ordinal: 326000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #73 (change `recap-merge-archive-cards`), closed by the user to ship. Two scenario checks pass with broken code:

1. `plugins/lifecycle/test/lifecycle-merge-card.test.ts:226` and `plugins/lifecycle/test/archive-offer.test.ts:247`: the fixtures put the requested/highest PR last, so a merge card that always picks the highest number, or an archive card that always picks the last record, still passes. Use a larger non-matching PR for the merge case and put the highest PR before a lower one for the archive case.
2. `apps/desktop/tests/unit/pull-request-push.spec.ts:63`: the test proves a signal exists, not the 2-second limit. Replacing `AbortSignal.timeout(2_000)` with a signal that never aborts still passes. Test that an unanswered main reply is cancelled at 2 s and the run settles without a push.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The merge and archive card checks fail when the selection rule is replaced by 'highest number' or 'last record'
- [ ] #2 The push test fails when the 2-second timeout is removed
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:35:49Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
