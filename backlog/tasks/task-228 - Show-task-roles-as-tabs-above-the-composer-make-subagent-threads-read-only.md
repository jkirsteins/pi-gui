---
id: TASK-228
title: Show task roles as tabs above the composer; make subagent threads read-only
status: To Do
assignee: []
created_date: '2026-12-07T15:28:24Z'
labels:
  - lifecycle
  - desktop
  - ux
dependencies: []
priority: medium
type: enhancement
ordinal: 235000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Problem
In a lifecycle task, the worker threads (designer, implementer, reviewer, PR babysitter) are shown nested under the lead thread in the sidebar. The sidebar is already deeply nested (project -> task -> threads), so the roles and the current stage are hard to see. The user can also open a worker thread and type into it, which bypasses the lead and breaks the rule that the lead coordinates all workers.

## Idea
Show the task's roles as a row of tabs directly above the prompt entry (composer) of the task, for example:

  [Lead] [Worker] [Reviewer] [PR Monitor]

- Each tab has a role icon and label. The active tab is outlined/pill-styled. Roles that have no thread yet are hidden or shown disabled.
- Clicking a tab switches the conversation view to that role's thread, in place, without going through the sidebar.
- When a subagent tab is active, the composer is read-only: the text input is replaced by an info banner such as "Subagents are read-only. The Lead Agent coordinates with them as necessary." plus a "Chat with Lead" button that switches back to the Lead tab. The context-usage meter and model/effort display of the viewed thread stay visible.
- The user can only send messages to the lead. Block sending to subagent threads in the UI (and ideally also at the main-process/IPC level, so a worker thread cannot be messaged by the user through any path).
- Worker threads should no longer need to be nested in the sidebar; the sidebar can show just the task (lead), with the tabs as the way to reach workers.

## Reference mockup (from the user)
A row of four tabs (Lead, Worker, Reviewer, PR Monitor) with Worker selected, above a grey composer box that shows the info line "Subagents are read-only. The Lead Agent coordinates with them as necessary.", a context meter (17%), the model chip ("<model> - High"), and a "Chat with Lead" button on the right.

## Pointers
- Composer: apps/desktop/src/features/conversation/composer-panel.tsx, hooks/use-session-composer.tsx
- Sidebar nesting: apps/desktop/src/features/threads/sidebar.tsx
- Role names/labels: plugins/lifecycle/src/roles.ts (roleLabel), plugins/lifecycle/src/workers.ts

## Open questions
- Should the stage (discuss/design/build/...) also be shown in the tab row, since stage visibility was the original motivation?
- Should "Worker" be one tab per role (designer, implementer) or one combined tab?
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A lifecycle task shows a role tab row above its composer listing the lead and each existing worker thread
- [ ] #2 Clicking a role tab shows that role's thread without using the sidebar
- [ ] #3 When a worker tab is active the composer cannot send; it shows the read-only notice and a Chat with Lead button that switches to the lead
- [ ] #4 The user cannot send a message to a worker thread through any UI path
- [ ] #5 Worker threads are no longer shown as nested rows under the task in the sidebar
<!-- AC:END -->
