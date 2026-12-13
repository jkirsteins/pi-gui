---
id: TASK-356
title: >-
  A filesystem error during lifecycle setup undo escapes and skips the recovery
  card
status: To Do
assignee: []
created_date: '2026-12-12T22:27:05Z'
updated_date: '2026-12-13T17:20:05Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 414000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the final review pass of PR #116 (change lifecycle-setup-commit-hooks, which makes lifecycle setup undo itself when its commit fails). The user chose to ship PR #116 without this fix. Reproduced by the reviewer in a scratch git repo; see .pi/task/review-log.md in that task's worktree.

In plugins/lifecycle/src/setup.ts, if a pre-commit hook replaces the fresh AGENTS.md with a directory holding a file, rmSync in the undo throws ERR_FS_EISDIR. The catch calls the same undo, which throws again, so setUpLifecycle returns no SetupResult. The thread gets no failed state and no recovery card, and the setup is left half done. Fix: catch errors inside the undo and return the "could not be fully undone" failure.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A filesystem error during the undo returns a failed SetupResult that says the setup could not be fully undone
- [ ] #2 The thread then shows the failed status and the recovery card
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:20:05Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-355, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
