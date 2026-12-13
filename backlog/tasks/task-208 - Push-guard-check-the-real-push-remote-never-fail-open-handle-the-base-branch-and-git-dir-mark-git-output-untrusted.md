---
id: TASK-208
title: >-
  Push guard: check the real push remote, never fail open, handle the base
  branch and --git-dir, mark git output untrusted
status: To Do
assignee: []
created_date: '2026-12-07T11:43:34Z'
updated_date: '2026-12-13T17:45:14Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/src/push-guard.ts
  - plugins/lifecycle/src/turn-end-push.ts
priority: medium
type: bug
ordinal: 214000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Raised as a review note on PR #46 (TASK-88, change push-on-turn-end). `pushVerdict` in plugins/lifecycle/src/push-guard.ts asks `gh` about its default repository, not the repository of the git remote the push actually goes to. It also lets the push go ahead when `gh` fails or times out. The turn-end push reuses it, so the "never push to a branch whose pull request is merged or closed" safeguard is not reliable when the push remote differs from gh's default repo, or when gh is unavailable. Decide whether to resolve the repo from the push remote URL and whether to hold the push (and report) instead of failing open.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The merged/closed pull request check asks about the repository of the remote the push goes to
- [ ] #2 Behaviour when gh is unavailable is decided with the user and covered by a test
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-157: Push guard: skip the task's base branch and document parsing limits
Review notes on PR #28 (TASK-87, change stop-babysitter-after-merge), plugins/lifecycle/src/push-guard.ts.

1. Lines 118-122: suppose the base branch has its own finished pull request (for example a merged jk -> main PR opened from jk). Then `gh pr list --head jk --state all` returns only that merged PR, and the guard refuses the lead's push of the primary checkout after a merge. Today jk returns []. Skip the guard when the branch is the task's base branch (place.base).
2. Lines 94-95, known parsing gaps that fail open or refuse harmlessly:
- `echo git push` counts as a push.
- A `cd` inside `( ... )` leaks past the subshell.
- pushd, `bash -c "git push"` and `$VAR` paths are not followed.
Document these, and fix the subshell case if cheap.

Acceptance criteria of TASK-157:
- [ ] #1 A push of the task's base branch is never refused, even when that branch has a merged pull request of its own
- [ ] #2 A test covers the subshell cd case, or the limits are documented next to the parser

### TASK-209: Label git output in turn-end push reports as untrusted in the lead's context
Raised as a review note on PR #46 (TASK-88, change push-on-turn-end). When a push fails, the report passed to the lead includes git's output, which can contain text controlled by the remote (for example hook messages). It reaches the lead's model context as user-role text next to the plugin's instructions. Keep that output visibly separate (for example in a fenced block) and label it as untrusted evidence, so a remote cannot inject instructions into the lead.

Acceptance criteria of TASK-209:
- [ ] #1 Git output in the failure report is fenced and labelled as untrusted output from git
- [ ] #2 A test checks that instruction-like text in git output stays inside the labelled block

### TASK-363: Push guard: resolve --git-dir / --work-tree pushes with git instead of skipping them
Found in the review of PR #122 (TASK-161, change untrack-junk-files); the user accepted it as a known limit and asked for this follow-up.

The lifecycle's closed-PR push guard (`pushGuard` / `pushTargets` in `plugins/lifecycle/src/push-guard.ts`, built on `gitCalls` in `plugins/lifecycle/src/git-commands.ts`) stops an agent from pushing to a task branch whose pull request is merged or closed. Since PR #122, a git call that names a repository with `--git-dir` or `--work-tree` (separate or `=` form) gets an unknown folder, and `pushTargets` skips it (fail-open). That fixed pushes to another repository being judged by the current checkout. But it means `git --git-dir=<this worktree's own git dir> push` is no longer checked, while a plain `git push` in the same place is refused. The reviewer reproduced this with a scratch linked worktree and a fake merged PR.

Fix idea: resolve the target with `git rev-parse --absolute-git-dir` (and `--show-toplevel`) run with the same global options and cwd, and judge that checkout. Skip the push only when that lookup fails.

Acceptance criteria of TASK-363:
- [ ] #1 A push with --git-dir or --work-tree that selects the current task worktree is refused when its pull request is finished, like a plain git push
- [ ] #2 A push with --git-dir naming another repository is judged by that repository, not the current checkout
- [ ] #3 When git cannot resolve the named repository, the push is let through as before
<!-- SECTION:NOTES:END -->
