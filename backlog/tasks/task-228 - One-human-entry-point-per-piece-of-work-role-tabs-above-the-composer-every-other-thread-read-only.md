---
id: TASK-228
title: >-
  One human entry point per piece of work: role tabs above the composer, every
  other thread read-only
status: In Progress
assignee: []
created_date: '2026-12-07T15:28:24Z'
updated_date: '2026-12-21T21:42:34Z'
labels:
  - lifecycle
  - desktop
  - ux
  - epic-workflow
dependencies: []
priority: medium
type: enhancement
ordinal: 235000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Rule
Each piece of work has exactly one thread a human can type into (its entry point). Every other thread in that work is read-only for humans:
- A lifecycle task (no workflow): the entry point is the task lead. Its workers (designer, implementer, reviewer, PR babysitter) are read-only.
- An epic workflow: the entry point is the workflow thread. Every subtask lead started by the workflow, and every worker of those leads, is read-only.
- A thread outside any task or workflow keeps working as today.
- No override: the user cannot unlock a read-only thread (decided by the user on 2026-12-11). A stuck lead or worker is handled through its entry point.

## Problem
In a lifecycle task, the worker threads are nested under the lead in the sidebar. The sidebar is already deeply nested (project -> task -> threads), so roles and the current stage are hard to see. The user can open a worker thread and type into it, which bypasses the lead and breaks the rule that the lead coordinates all workers.

The same gap exists one level up in epic workflows. The change `workflow-thread-single-entry-point` (PR #76, open at the time of writing) moves a workflow lead's cards and `ask_user` questions into the workflow thread, so lead threads show no card. But the lead's composer is still enabled, so the user can type into a lead directly and bypass the workflow thread.

## Idea
Show the task's roles as a row of tabs directly above the composer, for example:

  [Lead] [Worker] [Reviewer] [PR Monitor]

- Each tab has a role icon and label. The active tab is outlined/pill-styled. Roles that have no thread yet are hidden or shown disabled.
- Clicking a tab switches the conversation view to that role's thread, in place, without going through the sidebar.
- When a read-only thread is shown, the composer is replaced by an info banner and a button that switches to the entry point:
  - worker of a plain task: "Subagents are read-only. The Lead Agent coordinates with them as necessary." + "Chat with Lead"
  - lead or worker inside a workflow: a notice that the workflow thread coordinates this subtask + "Chat with Workflow" (opens the workflow thread)
- The context-usage meter and model/effort display of the viewed thread stay visible.
- Block user sends to read-only threads in the UI and at the main-process/IPC level, so no path (composer, slash commands, queue edits, steer, drag-drop attachments, etc.) delivers a user message to them. Agent-to-agent messages (send_message_to_thread, workflow runner messages, merge-approved) keep working.
- Worker threads should no longer need to be nested in the sidebar; the sidebar can show just the task (lead), with the tabs as the way to reach workers. Workflow leads stay reachable from the workflow board.

## Reference mockup (from the user)
A row of four tabs (Lead, Worker, Reviewer, PR Monitor) with Worker selected, above a grey composer box that shows the info line "Subagents are read-only. The Lead Agent coordinates with them as necessary.", a context meter (17%), the model chip ("<model> - High"), and a "Chat with Lead" button on the right.

## Pointers
- Composer: apps/desktop/src/features/conversation/composer-panel.tsx, hooks/use-session-composer.tsx
- Sidebar nesting: apps/desktop/src/features/threads/sidebar.tsx, thread-groups.ts (isWorkflow, workflow links)
- Role names/labels: plugins/lifecycle/src/roles.ts (roleLabel), plugins/lifecycle/src/workers.ts
- Workflows: apps/desktop/contracts/workflows.ts, apps/desktop/electron/workflows/; PR #76 adds workflowLeadOf in apps/desktop/contracts/workflow-cards.ts
- Spec: openspec/specs/epic-workflow/spec.md

## Dependencies
- Build on PR #76 (workflow-thread-single-entry-point) once merged; it already routes workflow leads' cards and questions to the workflow thread.

## Open questions
- Should the stage (discuss/design/build/...) also be shown in the tab row?
- Should "Worker" be one tab per role (designer, implementer) or one combined tab?
- In a workflow, should the tab row also list the subtask leads (or is the board enough)?
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A lifecycle task shows a role tab row above its composer listing the lead and each existing worker thread
- [x] #2 Clicking a role tab shows that role's thread without using the sidebar
- [x] #3 When a worker of a task outside a workflow is shown, the composer cannot send; it shows the read-only notice and a Chat with Lead button that switches to the lead
- [x] #4 When a lead started by an epic workflow, or one of its workers, is shown, the composer cannot send; it shows a read-only notice and a Chat with Workflow button that opens the workflow thread
- [ ] #5 The main process refuses a user message to a read-only thread through every IPC path, while agent and workflow-runner messages to it are still delivered
- [x] #6 Worker threads are no longer shown as nested rows under the task in the sidebar
- [x] #7 Threads outside any task or workflow, task leads outside a workflow, and workflow threads keep an enabled composer
- [x] #8 The UI offers no way for the user to unlock a read-only thread and send to it
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-17: Split by the user's choice. First slice (this task's OpenSpec change): pill row above the composer (one pill per main role plus one per helper, archived threads have no pill, a new chat shows only Lead), worker/helper threads leave the sidebar, read-only notice with Chat with Lead for task workers. Workflow-lead read-only and main-process blocking moved to subtasks.

2026-12-17: TASK-360.39 (iOS phone thread list and worker pills, lead thread 01a284ba-0a5c-70e6-a713-f13bc416d3d1) mirrors this change and reuses its role/parent data; it waits for this PR to merge into jk. Its lead asked for a send_message_to_thread note (1) when the design is approved, with the change name, and (2) when the PR merges or is closed.

2026-12-17: First slice merged in PR #188 (https://github.com/jkirsteins/pi-gui/pull/188), merge commit 610388fe, OpenSpec change worker-pills. It delivers task worker pills above the message box (role pills plus helper pills with vendor marks, no pill for archived threads), read-only workers and helpers with Chat with Lead (no rename; question cards stay answerable), task workers removed from the sidebar (workflow subtask leads stay nested, each with its own pills; plain threads unchanged), and a neutral grey rolled-up sidebar spinner. The OpenSpec change was merged before it was archived into openspec/specs, so `openspec archive worker-pills` still has to run on jk. TASK-360.39's lead was told. Remaining work: TASK-228.1, TASK-228.2 and TASK-228.3.

2026-12-21: TASK-228.1 merged in PR #203 (merge commit 6619f9ec): workflow subtask leads and their workers/helpers are read-only with Chat with Workflow; shared rule readOnlyEntryOf in apps/desktop/contracts/task-threads.ts. Remaining: TASK-228.2, TASK-228.3.
<!-- SECTION:NOTES:END -->
