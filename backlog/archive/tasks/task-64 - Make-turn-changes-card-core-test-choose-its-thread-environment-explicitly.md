---
id: TASK-64
title: Make turn-changes-card core test choose its thread environment explicitly
status: To Do
assignee: []
created_date: '2026-12-06T11:08:41Z'
updated_date: '2026-12-13T17:26:52Z'
labels: []
dependencies: []
priority: low
type: chore
ordinal: 63000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #2 (change default-new-thread-to-worktree). apps/desktop/tests/core/turn-changes-card.spec.ts:105 clicks Start thread directly in a git folder, so since the Worktree default it silently runs in a new worktree. It still passes, but it should click Local (or Worktree) explicitly so the test states what it exercises.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 turn-changes-card.spec.ts selects the environment explicitly before starting a thread in a git folder and still passes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:26:52Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
