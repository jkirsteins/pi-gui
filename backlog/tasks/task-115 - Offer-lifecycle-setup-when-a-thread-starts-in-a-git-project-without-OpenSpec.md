---
id: TASK-115
title: Offer lifecycle setup when a thread starts in a git project without OpenSpec
status: To Do
assignee: []
created_date: '2026-12-06T17:47:31Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/src/backlog.ts
  - plugins/lifecycle/src/state.ts
priority: medium
type: feature
ordinal: 115000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lifecycle switches on only when the thread runs in a task worktree AND the checkout has openspec/config.yaml (active in plugins/lifecycle/extensions/lifecycle.ts:116). pi-gui still creates a worktree for every new thread, so in a git project without OpenSpec a thread looks like a task thread but runs as a plain pi thread: no stages, no task state, no edit guard, no always-push rule. The user cannot tell from the sidebar (there is simply no stage badge) and assumes the lifecycle rules apply.

Seen on 2026-12-06 in the Wordlike project (no openspec/ folder): the thread "Import AppStore management skill" (worktree .../worktrees/wordlike/there-is-a-claude-1be962) edited .gitignore, added .agents/skills and .claude/skills/appstore, and ended its turn with "Nothing is committed yet". The user had to ask why the changes were not committed and took it for a lifecycle bug. The worktree had no .pi/task/state.json.

Decided by the user (2026-12-06): fix this by offering the lifecycle setup in such projects, not by widening TASK-88 (turn-end commit and push) to non-lifecycle threads.

Precedent: the backlog_init tool already offers to create a Backlog.md backlog in a project that has none, only after the user confirms (plugins/lifecycle/src/backlog.ts). The OpenSpec setup should follow the same pattern: ask, then set up and commit only the new files. Related: TASK-88 (turn-end push for lifecycle threads), TASK-30 (where OpenSpec files live for repositories the user does not own; a project the user does not own may need a different answer than "add openspec/ to the repo").
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a thread starts in a pi-gui task worktree of a git project with no openspec/config.yaml, the thread is told the lifecycle is off and why, and the user is offered the setup in a question card
- [ ] #2 The offer is made at most once per project unless the user asks again; declining is remembered and threads in that project then run without further prompts
- [ ] #3 On confirmation the plugin runs the OpenSpec setup in the primary checkout, commits only the new OpenSpec files, and the next thread in that project starts with the lifecycle active
- [ ] #4 The setup never commits or changes unrelated files in the primary checkout and never rebases or force-pushes
- [ ] #5 A thread running without the lifecycle in a task worktree is visibly marked as such in the sidebar or thread header, so it cannot be mistaken for a lifecycle thread
- [ ] #6 Projects that are not git repositories, and the primary checkout itself, are not offered the setup
- [ ] #7 Tests in plugins/lifecycle/test cover the offer, the decline memory and the setup against a real temporary git repository; an Electron test asserts the no-lifecycle marker
<!-- AC:END -->
