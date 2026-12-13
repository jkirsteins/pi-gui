---
id: TASK-309
title: Merge and archive cards can link a same-numbered PR from another repository
status: To Do
assignee: []
created_date: '2026-12-10T13:18:49Z'
updated_date: '2026-12-13T17:26:24Z'
labels:
  - lifecycle
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/73
  - plugins/lifecycle/src/card-body.ts
priority: medium
type: bug
ordinal: 328000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #73 (change `recap-merge-archive-cards`), closed by the user to ship.

`plugins/lifecycle/src/card-body.ts:42` picks the pull request link by number from the records the app pushes. PR numbers are per repository, and the app's PullRequestOwner unions the branch lookup with remembered created PRs, sorted by repository. In the real app, with an open `acme/widgets#21` and a previously created, merged `aaa/fork#21`, the ready merge card linked `aaa/fork#21`.

Fix: when the number matches more than one URL, show no link (the contract already allows a missing link), or match by repository too.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With two tracked PRs that share a number in different repositories, the merge card never links the wrong one
- [ ] #2 A test covers the duplicate-number case and fails on the current code
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:26:24Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
