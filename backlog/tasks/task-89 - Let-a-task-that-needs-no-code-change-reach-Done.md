---
id: TASK-89
title: Let a task that needs no code change reach Done
status: To Do
assignee: []
created_date: '2026-12-06T14:56:45Z'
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
Why: some lead threads only investigate and file backlog tasks. Example: the 2026-12-06 thread that analysed the stuck PR Babysitter and filed TASK-87 and TASK-88. Such a thread finishes its work in Discuss but can never reach Done. Stages only move forward one at a time (plugins/lifecycle/src/stages.ts:22), and the gate into done requires a merged pull request (merged in plugins/lifecycle/src/gates.ts). So the thread never gets the green Done check in the sidebar, and the user cannot tell finished threads from abandoned ones.

How the check is drawn today: StageTitle in apps/desktop/src/features/threads/sidebar.tsx shows a CheckIcon when the title starts with "[Done] " (splitStageTitle in apps/desktop/src/features/threads/stage-title.ts). The lifecycle plugin writes "[Stage] <task name>" only for a lead with a task name (nameLead in plugins/lifecycle/extensions/lifecycle.ts). The task name is given only when leaving discuss. Such a thread stays titled "New thread" with stage discuss in .pi/task/state.json.

The task-done offer to archive (TASK-70) should also apply to threads closed this way.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A lead in discuss with no OpenSpec change can move to done with set_stage, giving a task name
- [ ] #2 That move is refused if the worktree has uncommitted changes or unpushed commits, or if the primary checkout has unpushed backlog commits, and the message names what is unpushed
- [ ] #3 That move is refused if an OpenSpec change exists for the task, or if the branch has commits not on the base branch; such tasks still go through design, build, pr, review and monitor
- [ ] #4 After the move the thread title is [Done] <task name> and the sidebar shows the green check
- [ ] #5 Tests in plugins/lifecycle/test cover the allowed move and each refusal; an Electron test asserts the check appears in the sidebar
<!-- AC:END -->
