---
id: TASK-547
title: Merge queue reruns full CI when jk moved only by backlog-file commits
status: To Do
assignee: []
created_date: '2026-12-29T15:03:58Z'
labels:
  - lifecycle
  - merge-queue
  - ci
dependencies: []
priority: medium
type: enhancement
ordinal: 763000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: seen in TASK-473.29 (PR #306, epic TASK-473). pi-gui saves every backlog change as a commit on jk. While PR #306 was first in the merge queue with all five CI checks green, a backlog-only commit (a text change in TASK-473.1's backlog file) landed on jk, so the queue made the PR update and wait for a full CI run again (about 12 minutes). Every task behind it waited too. With many tasks running, backlog commits land often, so this can repeat.
Scope: design whether the queue may keep an existing green CI result when jk moved only by commits that touch backlog/ files and nothing else, without weakening the guarantee that what merges was tested with the newest code. Not tested; needs a proper design. Alternative: keep backlog commits from moving jk while a task is at the head.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A backlog-only change on jk does not force the task at the head of the merge queue to wait for a full CI run again
- [ ] #2 A change to any non-backlog file still requires CI on the updated branch
<!-- AC:END -->
