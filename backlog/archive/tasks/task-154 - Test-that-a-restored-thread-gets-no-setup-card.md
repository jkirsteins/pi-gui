---
id: TASK-154
title: Test that a restored thread gets no setup card
status: To Do
assignee: []
created_date: '2026-12-06T21:08:07Z'
updated_date: '2026-12-13T17:30:10Z'
labels:
  - lifecycle
  - plugin
dependencies: []
priority: low
type: task
ordinal: 152000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR 29 (TASK-115). plugins/lifecycle/test/lifecycle-setup-offer.test.ts:127: the fake getEntries always returns [], so no test covers the restored-thread path (firstRunDone from message entries, lifecycle.ts around lines 241-243), where a resumed thread must not get the setup card.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:30:10Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
