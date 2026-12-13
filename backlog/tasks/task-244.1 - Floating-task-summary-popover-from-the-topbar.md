---
id: TASK-244.1
title: Floating task summary popover from the topbar
status: Done
assignee: []
created_date: '2026-12-08T13:32:11Z'
updated_date: '2026-12-13T17:14:28Z'
labels:
  - desktop
  - ux
  - lifecycle
  - actions
dependencies:
  - TASK-283
parent_task_id: TASK-244
priority: medium
type: feature
ordinal: 252000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-244. See the parent for the full idea, candidate content and mockup notes.

A small card that opens under a topbar button (apps/desktop/src/app/topbar.tsx) and shows glanceable facts about the current task, grouped in sections. Mockup sections: ENVIRONMENT (running locally or remote, repository, branch), CHAT (cost so far, turn count), WORK (linked ticket, N files changed +X -Y, a link to open the Preview tab in the side panel). Could also show stage and PR state.

Content is not decided. Before building, pick the fields and write measurable acceptance criteria here.

## Added scope (2026-12-09): run actions in the current worktree

Decided by the user on 2026-12-09, during the UI/UX exploration for deterministic (non-AI) actions. The full feature is in the backlog task for project actions, which this card builds on (see Dependencies).

- The main actions surface runs discovered scripts (package.json scripts, Makefile targets) in the project's primary checkout, on its default branch (for pi-gui that is `jk` in ~/Projects/pi-gui). It never runs them in a worktree.
- This floating card is where the user runs the same discovered scripts in the current thread's worktree (the checkout the thread works in, on its feature branch). Example: start the dev server for a feature branch, while the app rebuild runs from the primary checkout.
- The card has an ACTIONS section: the worktree's discovered scripts (pinned first) with a Run button each, and the worktree's running or recent runs with state (running, succeeded, failed), elapsed time, and Stop and Show output buttons.
- Runs started here are the same kind of managed run as the primary-checkout ones. They use the same run owner and appear in the same global run list, labelled with the worktree or branch they run in.
- A thread in the primary checkout (no worktree) shows the primary checkout's scripts here instead, labelled as such.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The fields shown are chosen and each has a measurable acceptance criterion written here
- [ ] #2 The card lists the current worktree's discovered scripts and runs one in that worktree's folder when the user clicks Run; a run started here shows its state, elapsed time, Stop and Show output in the card and in the global run list
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09: TASK-283 was split. TASK-283 now covers primary-checkout runs only. The worktree run behaviour this card's ACTIONS section needs (runs in the thread's worktree, nesting under the thread, ending with the thread or worktree) is TASK-284. Build the ACTIONS section together with TASK-284.

Done: shipped by OpenSpec change floating-task-summary (PR #70).
<!-- SECTION:NOTES:END -->
