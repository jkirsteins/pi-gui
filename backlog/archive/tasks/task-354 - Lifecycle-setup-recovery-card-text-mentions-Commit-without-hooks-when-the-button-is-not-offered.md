---
id: TASK-354
title: >-
  Lifecycle setup recovery card text mentions Commit without hooks when the
  button is not offered
status: To Do
assignee: []
created_date: '2026-12-12T22:07:18Z'
updated_date: '2026-12-13T17:37:40Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 412000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #116 (change lifecycle-setup-commit-hooks). After a preflight failure (for example dirty AGENTS.md), the recovery card's text still mentions "Commit without hooks", but that option only appears after a commit failure that was undone. The text should only name the actions the card actually offers. The skip action itself is correctly gated on a UI click.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a preflight setup failure, the recovery card text does not mention Commit without hooks
- [ ] #2 After an undone commit failure, the card text and options still include Commit without hooks
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:37:40Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
