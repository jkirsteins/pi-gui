---
id: TASK-355
title: >-
  Lifecycle setup undo: literal git paths, recover from filesystem errors, never
  delete user files
status: To Do
assignee: []
created_date: '2026-12-12T22:27:05Z'
updated_date: '2026-12-13T17:45:04Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 413000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the final review pass of PR #116 (change lifecycle-setup-commit-hooks, which makes lifecycle setup undo itself when its commit fails). The user chose to ship PR #116 without this fix. Reproduced by the reviewer in a scratch git repo; see .pi/task/review-log.md in that task's worktree.

plugins/lifecycle/src/setup.ts passes its exact list of changed paths to git add, git commit, git restore and git rm as pathspecs. A tracked file literally named `openspec/a*.md` also matches `openspec/abc.md`, so the undo resets the user's edits to abc.md. Fix: use GIT_LITERAL_PATHSPECS=1 or :(literal) for every git call that takes the list.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every git call in the setup that takes the changed path list treats the paths as literals
- [ ] #2 A test with a tracked file named a*.md shows an edited abc.md is left alone by the undo
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-356: A filesystem error during lifecycle setup undo escapes and skips the recovery card
Found in the final review pass of PR #116 (change lifecycle-setup-commit-hooks, which makes lifecycle setup undo itself when its commit fails). The user chose to ship PR #116 without this fix. Reproduced by the reviewer in a scratch git repo; see .pi/task/review-log.md in that task's worktree.

In plugins/lifecycle/src/setup.ts, if a pre-commit hook replaces the fresh AGENTS.md with a directory holding a file, rmSync in the undo throws ERR_FS_EISDIR. The catch calls the same undo, which throws again, so setUpLifecycle returns no SetupResult. The thread gets no failed state and no recovery card, and the setup is left half done. Fix: catch errors inside the undo and return the "could not be fully undone" failure.

Acceptance criteria of TASK-356:
- [ ] #1 A filesystem error during the undo returns a failed SetupResult that says the setup could not be fully undone
- [ ] #2 The thread then shows the failed status and the recovery card

### TASK-357: Lifecycle setup undo can delete a user file saved into openspec/ while openspec init runs
Found in the final review pass of PR #116 (change lifecycle-setup-commit-hooks, which makes lifecycle setup undo itself when its commit fails). The user chose to ship PR #116 without this fix. Reproduced by the reviewer in a scratch git repo; see .pi/task/review-log.md in that task's worktree.

plugins/lifecycle/src/setup.ts snapshots openspec/ before and after `openspec init` and treats every new or changed path as written by init. A file the user saves into openspec/ during init counts as init's, so when the commit then fails (for example a pre-commit hook rejects it), the undo deletes it and reports rolledBack: true. Only happens in a project getting OpenSpec for the first time, in a roughly one-second window. A full fix may need a lock or a way to learn exactly what init wrote.

Acceptance criteria of TASK-357:
- [ ] #1 A file the user saves into openspec/ while openspec init runs survives the undo after a failed setup commit
- [ ] #2 A test reproduces the race and fails on the current code

### TASK-153: Harden setup.ts instruction-file handling: markers, CRLF, code fences, fs errors
From the review of PR 29 (TASK-115), plugins/lifecycle/src/setup.ts: (1) lines 67-74: a file with only a start marker gets a fresh section appended; the next run replaces everything from the old start marker to the new end marker and deletes user text between them. (2) lines 52-65: the paragraph split ignores CRLF (the whole file is one paragraph and gets duplicated) and fenced code blocks (blank lines inside a fence split it; dropping a shared fragment can break the fence); CLAUDE-only paragraphs under a dropped shared heading end up under whatever heading ends AGENTS.md. (3) line 195: writeInstructions has no error handling; an fs error after openspec init (EISDIR, EACCES, ELOOP) throws out of setUpLifecycle and before_agent_start and leaves openspec/ uncommitted with no report. (4) line 125: join instead of resolve for the link target, so an absolute CLAUDE.md link to the same AGENTS.md is reported as foreign (harmless).
<!-- SECTION:NOTES:END -->
