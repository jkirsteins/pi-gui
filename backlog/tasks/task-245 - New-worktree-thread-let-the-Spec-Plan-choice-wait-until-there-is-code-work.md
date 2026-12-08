---
id: TASK-245
title: 'New worktree thread: let the Spec / Plan choice wait until there is code work'
status: To Do
assignee: []
created_date: '2026-12-08T13:32:50Z'
labels:
  - lifecycle
  - desktop
  - ux
dependencies: []
references:
  - apps/desktop/src/features/threads/task-kind-choice.ts
  - apps/desktop/src/features/threads/new-thread-view.tsx
  - plugins/lifecycle/src/state.ts
  - plugins/lifecycle/extensions/lifecycle.ts
priority: medium
type: feature
ordinal: 254000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: the new-thread composer (apps/desktop/src/features/threads/new-thread-view.tsx, shown by showsTaskKindChoice in task-kind-choice.ts) makes the user pick Spec or Plan for every worktree thread in an OpenSpec project with the lifecycle on. For a quick chat, such as "backlog this idea", neither fits. The user should not have to choose a workflow before they know whether code will change.

Proposed mental model: a thread is a conversation first and a task only when it needs a contract.
- The discuss stage is already a plain chat. Make "no kind yet" the default instead of Spec.
- The kind is decided when leaving discuss (discuss -> design), the first moment a contract (OpenSpec change or plan file) is needed. The lead proposes Spec or Plan from the conversation; the user confirms on a card (same pattern as switch_task_kind).
- A chat that never needs code (backlogging, questions, investigation) ends from discuss with set_stage done + outcome "completed", without ever choosing a kind.
- The composer chip can stay as an optional pre-pick for users who already know ("Spec", "Plan", or unset = "Decide later"), not a required choice.
- Local vs Worktree stays about where files live, not about process. Do not overload it as "chat mode".

Open questions:
- Should the worktree itself be created lazily (only when leaving discuss), so pure chats do not leave empty worktrees behind?
- Which prompt does an unset-kind lead get in discuss (lead.md minus the kind-specific parts)?
- How the gate for discuss -> design refuses until a kind is chosen.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A new worktree thread in an OpenSpec project can be started without choosing Spec or Plan, and the lead runs the discuss stage normally
- [ ] #2 Leaving discuss for design requires a kind; the lead asks the user to confirm Spec or Plan on a card when none was pre-picked
- [ ] #3 A thread with no kind can end from discuss with outcome completed (for example after only creating a backlog task)
- [ ] #4 Pre-picking Spec or Plan in the composer still works as today
<!-- AC:END -->
