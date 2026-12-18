---
id: TASK-29
title: Automatic worktree and branch cleanup when a task closes
status: Done
assignee: []
created_date: '2026-12-05T18:04:55Z'
updated_date: '2026-12-18T18:38:52Z'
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
- [x] #1 pi-gui records every worktree it creates with path, branch, owner thread and creation time
- [x] #2 Archiving the owner thread (directly or by cascade from a parent) removes its worktree folder and local pi/* branch, with no merge, push or dirty check
- [x] #3 Archiving a non-owner thread in the worktree leaves the worktree in place
- [x] #4 Remote branches, session history and transcripts are never deleted; worktrees created before this change are neither removed nor counted
- [x] #5 Settings shows the running totals of worktrees successfully created and successfully removed
- [x] #6 A thread whose worktree was removed offers no Unarchive
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-18: the disk filled up with 273 task worktrees (224 merged and archived were removed by hand at the user's request) and about 150 GB of Rust `target/` folders. Related: TASK-443 (Rust build output per worktree).

2026-12-18: picked up as OpenSpec change track-and-clean-task-worktrees (from the TASK-360 epic workflow thread). Scope decided with the user: track every new pi-gui worktree with an owner thread (the top-level thread: lead or plain thread); archiving the owner (directly or by cascade) removes the worktree and its local pi/* branch with no git checks; remote branches, transcripts and pre-existing worktrees untouched; a thread whose worktree was removed has no Unarchive and opens read-only if simple; Settings shows totals of worktrees created and removed (failures not counted).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #198 (merge commit f7906883) as OpenSpec change track-and-clean-task-worktrees, now in openspec/specs/worktree-cleanup.
- pi-gui records every worktree it creates in <userData>/tracked-worktrees.json, with path, branch, project, owner thread and creation time. The owner is the thread the worktree was made for: a new Worktree thread, a start_thread thread, an epic lead or a fork.
- Archiving the owner removes the folder and its local pi/* branch in the background, with no merged, pushed or dirty check. This applies when the owner is archived directly, through the new epic cascade (archiving a workflow thread archives its leads and their workers), or by the finished-lead auto-archive.
- A removal counts only when git and the file system confirm that both the folder and the branch are gone.
- Remote branches and transcripts are kept. Worktrees from before this change are ignored.
- A thread whose worktree was removed opens read-only, and main refuses to restore it.
- Settings shows the created and removed totals.
- The thread-less "Create permanent worktree" action was deleted.
Follow-ups: TASK-444, TASK-445.
<!-- SECTION:FINAL_SUMMARY:END -->
