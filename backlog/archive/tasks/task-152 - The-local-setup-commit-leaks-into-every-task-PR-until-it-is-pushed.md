---
id: TASK-152
title: The local setup commit leaks into every task PR until it is pushed
status: To Do
assignee: []
created_date: '2026-12-06T21:08:00Z'
updated_date: '2026-12-13T17:19:48Z'
labels:
  - lifecycle
  - plugin
dependencies: []
priority: medium
type: task
ordinal: 150000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR 29 (TASK-115). The setup commits in the primary checkout and does not push (like backlog setup). The fast-forward (lifecycle.ts around lines 295-306) brings that unpushed commit into the accepting task branch, and every later worktree branches from it, so every task PR contains 'chore: set up OpenSpec and agent instructions' until the user pushes the primary branch. At least say so in the acceptance notice; consider offering to push it.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:19:48Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-343, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
