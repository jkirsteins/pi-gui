---
id: TASK-234
title: A primary checkout made with --separate-git-dir is misread as a task worktree
status: To Do
assignee: []
created_date: '2026-12-07T17:40:11Z'
updated_date: '2026-12-13T17:34:12Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/src/state.ts
priority: low
type: bug
ordinal: 241000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while reviewing PR #46 (TASK-88, change push-on-turn-end). `findCheckout` in plugins/lifecycle/src/state.ts treats a checkout as a linked task worktree when its git dir differs from the folder layout it expects. A primary checkout created with `git init --separate-git-dir` is then misread as a task worktree. This predates TASK-88 and affects stages, the edit guard and the prompts. Since TASK-88 the only new effect is that the turn-end push may push that checkout's already-committed branch. A fix attempted inside PR #46 introduced a newline-in-path bug and was reverted to keep that change small; do it here with separate git calls per path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A primary checkout whose git folder is elsewhere is not treated as a task worktree
- [ ] #2 A checkout path containing a newline is still found
- [ ] #3 Both cases are covered by tests against real temporary repositories
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:34:12Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
