---
id: TASK-161
title: Task files under .pi/task/ keep getting committed
status: Done
assignee: []
created_date: '2026-12-06T21:41:44Z'
updated_date: '2026-12-13T16:57:23Z'
labels:
  - lifecycle
  - plugin
dependencies: []
priority: medium
type: bug
ordinal: 159000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: .pi/task/ (state.json, review-log.md) is local task state, but it is ignored only through .git/info/exclude on this machine, so nothing stops it from being committed. 4f6945aa stopped tracking .pi/task/review-log.md; PR #28 (stop-babysitter-after-merge) committed it again in 139d812d and b655fa55. Every branch that merges jk then tracks it, and git overwrites that task's own log on checkout or pull: it happened to PR #29 (lifecycle-setup-offer), whose review log was replaced by PR #28's. A modified tracked log then fails the monitor gate's clean-worktree check.

Direction: make the ignore travel with the repository rather than with one machine (for example, the plugin writes .pi/task/.gitignore containing '*' whenever it creates .pi/task/), and add a check that fails when anything under .pi/task/ is tracked.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A fresh clone of a repository using the lifecycle ignores everything under .pi/task/ without any machine-local exclude
- [ ] #2 A check fails when a file under .pi/task/ is tracked by git
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up in the Spec task "Untrack junk files", OpenSpec change untrack-junk-files. Direction agreed with the user: move the lifecycle's per-task folder out of pi's .pi/ to .pi-gui/bundled-plugins/lifecycle/, migrate old .pi/task/ folders, tell every role never to commit or force-add task files, and untrack .pi/task/review-log.md. TASK-304 asks for part of the same outcome.

Closed as duplicates: TASK-304, TASK-272
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #122 (merged): the lifecycle's per-task files moved out of pi's .pi/ into a plugin-owned folder (.pi-gui/bundled-plugins/lifecycle/), kept out of git via .git/info/exclude with no project .gitignore change; old .pi/task/ folders migrate on first use. A new built-in git force guard makes every agent forced git add/push ask the user (Allow once / Refuse), refusing without UI. .pi/task/review-log.md and plans/*.md untracked; f1, video debug PNGs and docs/pr-63 PNGs deleted. Specs reworded to name no lifecycle paths. Known limit: TASK-363.
<!-- SECTION:FINAL_SUMMARY:END -->
