---
id: TASK-170
title: 'Merge card: skip stopped runs and test the slow-gh guard'
status: To Do
assignee: []
created_date: '2026-12-06T22:11:13Z'
updated_date: '2026-12-13T17:31:26Z'
labels: []
dependencies: []
priority: low
type: enhancement
ordinal: 168000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #25 (TASK-142, offer-merge-when-ready).
1. plugins/lifecycle/extensions/lifecycle.ts (merge card agent_settled handler) ignores event.aborted, so a run the user stopped still raises the merge card when it settles. The archive card skips aborted settles; the merge card probably should too.
2. The `run === runs` guard (stops a slow gh check from opening a card after a newer run started) has no test; removing it fails nothing. Add a unit test in plugins/lifecycle/test/lifecycle-merge-card.test.ts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A stopped (aborted) lead run in monitor does not raise the merge card
- [ ] #2 A test fails if the slow-gh run guard is removed
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:31:26Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
