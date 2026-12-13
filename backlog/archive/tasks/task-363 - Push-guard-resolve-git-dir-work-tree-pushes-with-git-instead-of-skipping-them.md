---
id: TASK-363
title: >-
  Push guard: resolve --git-dir / --work-tree pushes with git instead of
  skipping them
status: To Do
assignee: []
created_date: '2026-12-13T16:52:05Z'
updated_date: '2026-12-13T17:19:06Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/122
priority: low
type: bug
ordinal: 438000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #122 (TASK-161, change untrack-junk-files); the user accepted it as a known limit and asked for this follow-up.

The lifecycle's closed-PR push guard (`pushGuard` / `pushTargets` in `plugins/lifecycle/src/push-guard.ts`, built on `gitCalls` in `plugins/lifecycle/src/git-commands.ts`) stops an agent from pushing to a task branch whose pull request is merged or closed. Since PR #122, a git call that names a repository with `--git-dir` or `--work-tree` (separate or `=` form) gets an unknown folder, and `pushTargets` skips it (fail-open). That fixed pushes to another repository being judged by the current checkout. But it means `git --git-dir=<this worktree's own git dir> push` is no longer checked, while a plain `git push` in the same place is refused. The reviewer reproduced this with a scratch linked worktree and a fake merged PR.

Fix idea: resolve the target with `git rev-parse --absolute-git-dir` (and `--show-toplevel`) run with the same global options and cwd, and judge that checkout. Skip the push only when that lookup fails.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A push with --git-dir or --work-tree that selects the current task worktree is refused when its pull request is finished, like a plain git push
- [ ] #2 A push with --git-dir naming another repository is judged by that repository, not the current checkout
- [ ] #3 When git cannot resolve the named repository, the push is let through as before
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:19:06Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-208, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
