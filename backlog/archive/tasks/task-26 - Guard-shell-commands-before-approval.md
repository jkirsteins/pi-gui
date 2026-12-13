---
id: TASK-26
title: Guard shell commands before approval
status: To Do
assignee: []
created_date: '2026-12-05T18:04:04Z'
updated_date: '2026-12-13T17:15:07Z'
labels:
  - safety
  - gates
  - plugin
milestone: m-1
dependencies:
  - TASK-6
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: medium
type: feature
ordinal: 26000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the edit guard refuses code edits while the stage is Discuss or Design, but it only covers pi's `edit` and `write` tools. A shell command can still change code before the design is approved: a redirect, `sed -i`, `git apply`, a script. The rule the guard stands for ("code cannot be written before approval", and anything that must always hold is enforced by code) therefore has a hole. This was accepted as a known gap for the MVP.

What is known:
- The guard is a `tool_call` hook in the lifecycle plugin that asks one function, `editAllowed(stage, absPath, root)`. Allowed paths before approval: `openspec/`, `backlog/`, and the plugin's own `.pi/task/`.
- The same hook sees shell tool calls and can block them with a visible reason.
- Shell cannot simply be switched off in Discuss and Design. The "verify, do not defer" rule requires the lead to test every assumption before the design is approved, in a throwaway spike if needed, and the Design -> Build gate script runs the repo's test command.

Nothing about the method is decided. The design does not cover this.

Open questions:
- How to tell a command that only reads from one that writes. A shell command line cannot be judged reliably from its text.
- Whether to block up front, or to compare the worktree before and after each command and refuse or undo changes outside the allowed paths.
- Where a throwaway spike may write while the guard is on.
- Whether build output and installed dependencies (for example `node_modules`, ignored by git) count as changes.
- How this fits with the broader task on limits for agents, which also needs to keep shell commands inside the worktree.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the stage at discuss or design, a shell command that changes a tracked source file is refused or undone: git status --short shows no change outside openspec/, backlog/ and .pi/task/ afterwards, and the thread shows the reason
- [ ] #2 With the stage at design, read-only commands (git log, ls, the repo's test command) still run
- [ ] #3 With the stage at design, a throwaway spike can still be written and run in the place the design chooses for it
- [ ] #4 From build onward the guard blocks no shell command
- [ ] #5 node --test in plugins/lifecycle covers the cases above with a fake exec
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:15:07Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-237, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
