---
id: TASK-146
title: >-
  Lifecycle silently stops engaging in task worktrees of a project that has
  OpenSpec
status: To Do
assignee: []
created_date: '2026-12-06T20:10:12Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/extensions/lifecycle.ts
  - apps/desktop/electron/extensions/lifecycle-builtin.ts
priority: high
type: bug
ordinal: 146000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in a project with OpenSpec, a thread in a task worktree must run under the lifecycle (stages, edit guard, OpenSpec change as the contract). On 2026-12-06 it stopped doing so without any sign, and an agent implemented a change straight in code, skipping OpenSpec and leaving openspec/specs/user-questions/spec.md stale (commit 44a1587b, thread 'Agent Question Lacks Context', worktree .../worktrees/pi-gui/this-is-a-legibili-b99474).

Evidence from ~/.pi/agent/sessions: every pi-gui worktree thread started before about 19:52 UTC has the 'Lifecycle: role ...' announcement and a .pi/task/state.json; every one started after has neither, even though each worktree has openspec/config.yaml. The 'this-is-a-legibili' thread made 10 edit calls in stage discuss that the edit guard (tool_call handler in lifecycle.ts) should have refused; none were refused. The app process (~/Downloads/pi-gui.app, build 17:58 local, running since 18:01 local) did not change in between, so this is not a newly merged code change. All affected threads used provider anthropic or claude-bridge; earlier working threads used the same providers.

Not yet known: whether the extension stopped loading, place.active became false, or the input handler stopped assigning the lead role. Related: TASK-115 (marker for threads running without the lifecycle).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The root cause is identified and recorded in this task's notes, with the evidence that confirms it
- [ ] #2 A thread started in a task worktree of a project with openspec/config.yaml always runs under the lifecycle, including after the conditions that caused this failure
- [ ] #3 When the lifecycle should apply but cannot (load failure, unreadable state, or similar), the thread and the user are told so visibly instead of the thread silently running without it
- [ ] #4 A regression test reproduces the root cause and fails without the fix
<!-- AC:END -->
