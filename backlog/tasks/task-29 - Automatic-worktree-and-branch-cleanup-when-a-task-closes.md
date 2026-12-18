---
id: TASK-29
title: Automatic worktree and branch cleanup when a task closes
status: To Do
assignee: []
created_date: '2026-12-05T18:04:55Z'
updated_date: '2026-12-18T07:53:07Z'
labels:
  - lifecycle
  - fork
  - chief
milestone: m-1
dependencies:
  - TASK-9
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
priority: medium
type: feature
ordinal: 29000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: an anti-goal of the design is "finished tasks and worktrees piling up". Every task gets its own worktree and `pi/*` branch. If nothing removes them when the task closes, they accumulate.

What is known:
- pi-gui keeps worktrees on `pi/*` branches under the app's worktree root and prunes them at startup when merged and clean.
- That cleanup only removes a worktree when its branch was merged without squashing into an up-to-date local main. A squash-merged task is never recognised as merged, so squash-merged tasks would pile up.
- In this fork, PRs into `jk` are merged with a merge commit partly for this reason. Other repos the user works on may squash.
- In the design, closing a task is the Chief's job: it archives the task's threads and marks the ledger entry closed, and leaves worktree removal to pi-gui's own pruning.

Status: this is open question 3 of the design, "May closing a task delete its worktree and branch?". It is NOT decided. The recommendation is the design writer's: on close, when GitHub reports the PR merged and the worktree has no uncommitted changes, remove the worktree and delete the local `pi/*` branch; otherwise leave both and say so.

Open questions:
- Does the user agree that closing may delete the worktree and the local branch?
- Who does it before the Chief exists: the lead at Done, or nobody?
- Is the remote branch deleted too?
- Whether pi-gui's own pruning treats `jk` as the base in this fork (its rule speaks of a local main) has not been checked.
- Whether this is plugin code or needs a fork patch to pi-gui's pruning.

This is the first half of deferred item 7.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a task whose PR was merged with a merge commit is closed, git worktree list no longer shows its worktree and git branch --list 'pi/*' no longer shows its branch
- [ ] #2 The same holds for a task whose PR was squash-merged, with gh pr view --json state printing MERGED as the evidence used
- [ ] #3 When the worktree has uncommitted changes, both the worktree and the branch are left in place and the thread says so
- [ ] #4 When the PR is closed without merging or still open, both are left in place and the thread says so
- [ ] #5 A test in a temp repo covers the four cases above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-18: the disk filled up with 273 task worktrees (224 merged and archived were removed by hand at the user's request) and about 150 GB of Rust `target/` folders. Related: TASK-443 (Rust build output per worktree).
<!-- SECTION:NOTES:END -->
