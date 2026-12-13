---
id: TASK-89
title: >-
  Done means the task's commits are on the base branch, by merged PR or by
  direct backlog push
status: To Do
assignee: []
created_date: '2026-12-06T14:56:45Z'
updated_date: '2026-12-13T17:24:32Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/src/stages.ts
  - plugins/lifecycle/src/gates.ts
  - plugins/lifecycle/extensions/lifecycle.ts
  - apps/desktop/src/features/threads/sidebar.tsx
  - apps/desktop/src/features/threads/stage-title.ts
priority: medium
type: feature
ordinal: 92000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: every task changes the branch. A task whose output is backlog tasks still commits to the base branch: the backlog tools commit into the primary checkout on jk and push to origin/jk directly, with no pull request. Example: the 2026-12-06 thread that analysed the stuck PR Babysitter and filed TASK-87, TASK-88 and TASK-89 pushed 8 commits to origin/jk. So the difference between tasks is the route, not whether something changed. Code goes through a pull request; backlog commits go straight to the base branch.

The lifecycle only knows the PR route. Stages move forward one at a time (plugins/lifecycle/src/stages.ts:22), and the gate into done checks that a pull request is merged (merged in plugins/lifecycle/src/gates.ts). A backlog-route task cannot reach Done. It stays in discuss with no task name, titled "New thread", and never gets the green Done check in the sidebar. The user cannot tell a finished thread from an abandoned one.

First principle for the fix: Done means all of the task's commits are on the remote base branch. A merged pull request is one way to satisfy that; a pushed backlog commit is another. One check covers both: the commits are reachable from origin/<base>, and nothing is left uncommitted or unpushed.

Decided by the user (2026-12-06):
- A task's backlog commits are the ones made by backlog tool calls in that lead thread. The plugin records each such commit in the task state (.pi/task/state.json) as the tool call completes, so the gate does not have to guess from git history in the shared primary checkout.
- Backlog changes need no review. The backlog route has no review stage, and nothing in this task adds one.

How the check is drawn today: StageTitle in apps/desktop/src/features/threads/sidebar.tsx shows a CheckIcon when the title starts with "[Done] " (splitStageTitle in apps/desktop/src/features/threads/stage-title.ts). The lifecycle plugin writes "[Stage] <task name>" only for a lead with a task name (nameLead in plugins/lifecycle/extensions/lifecycle.ts), and the name is given only when leaving discuss.

Related: TASK-88 pushes backlog commits at turn end; TASK-70 offers to archive a Done task, which should also apply here.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each commit made by a backlog tool call in a lead thread is recorded in that task's state when the call completes
- [ ] #2 The gate into done passes when every commit the task made is reachable from origin/<base> and nothing is uncommitted or unpushed in the task's worktree or, for its recorded backlog commits, the primary checkout
- [ ] #3 A merged pull request satisfies that gate as it does today, with no change to the PR route
- [ ] #4 A lead whose only commits are recorded backlog commits pushed to the base branch can move from discuss to done with set_stage, giving a task name, with no review step
- [ ] #5 Backlog commits made by other threads in the same primary checkout neither block nor satisfy this task's gate
- [ ] #6 The direct move from discuss to done is refused when the task has an OpenSpec change or commits on its own branch that are not on the base branch; such tasks still go through design, build, pr, review and monitor
- [ ] #7 Every refusal names the commits or files that are not yet on the remote base branch
- [ ] #8 After the move the thread title is [Done] <task name> and the sidebar shows the green check
- [ ] #9 Tests in plugins/lifecycle/test cover both routes, commit recording and each refusal, one against a real temporary git repository with a bare remote; an Electron test asserts the check appears in the sidebar
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:24:32Z

---

Closed in the 2026-12-13 backlog trim: obsolete, because the code or process it refers to has changed since it was filed. set_stage done with outcome "completed" now ends tasks that have nothing to merge (close-backlog-task-on-done, offer-backlog-task-on-discuss).

---
<!-- COMMENTS:END -->
