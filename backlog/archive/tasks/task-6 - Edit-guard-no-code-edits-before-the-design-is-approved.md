---
id: TASK-6
title: 'Edit guard: no code edits before the design is approved'
status: Done
assignee: []
created_date: '2026-12-05T17:59:30Z'
updated_date: '2026-12-05T19:19:59Z'
labels:
  - plugin
  - gates
  - safety
milestone: m-0
dependencies:
  - TASK-5
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the first anti-goal of the design is "a task that starts building without approved acceptance criteria". A prompt that says "do not write code yet" is the weakest of the three layers that drive the lifecycle. The rule is that anything that must always hold is enforced by code, so the extension refuses the edit itself.

Decided:
- While the stage is Discuss or Design, edits to files outside `openspec/` and `backlog/` are refused. The build plan also allows `.pi/task/`, where the plugin keeps its own state. From Build onward everything is allowed.
- It is implemented in the extension's `tool_call` hook, which blocks pi's `edit` and `write` tools according to one pure function, `editAllowed(stage, absPath, root)`.
- Workers run in the lead's worktree, where the state file lives, so the same stage applies to them.
- In the primary checkout (not a task worktree) the lifecycle is passive and nothing is blocked.

Found in the spike: on pi 1.8.0 inside pi-gui a blocked `tool_call` shows its reason in the thread, so the agent and the user both see why the edit was refused.

Known gap, accepted for the MVP: the guard only covers the edit and write tools. A shell command can still create or change files before approval. That is the Later task "Guard shell commands before approval". More generally, limits on what workers may touch beyond this stage gate are instruction-only in the MVP.

This is one of the MVP's done-when checks: "an attempt to edit code before the design is approved is refused".
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 node --test in plugins/lifecycle passes the guard tests: in design, src/a.ts is refused and openspec/changes/x/proposal.md and backlog/tasks/x.md are allowed; in discuss the same; in build everything is allowed
- [ ] #2 In pi-gui, in a lead thread at Discuss, asking the agent to edit a source file ends in a refused tool call whose reason is visible in the thread, and git status --short in the worktree shows no change
- [ ] #3 In the same thread, writing a file under openspec/changes/ succeeds
- [ ] #4 Headless: the pi 1.8 CLI in a scratch repo refuses an edit to a source file while the stage is design
- [ ] #5 In a thread in the primary checkout, an edit to a source file is not blocked by the guard
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. src/guard.ts plus the tool_call hook: in discuss and design the edit and write tools are refused inside the worktree except under openspec/, backlog/ and .pi/task/; the state file is refused at every stage. Shell commands are not guarded yet (TASK-26). Spec: edit-guard.
<!-- SECTION:FINAL_SUMMARY:END -->
