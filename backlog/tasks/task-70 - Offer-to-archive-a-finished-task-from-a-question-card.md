---
id: TASK-70
title: Offer to archive a finished task from a question card
status: In Progress
assignee: []
created_date: '2026-12-06T11:22:20Z'
updated_date: '2026-12-06T17:48:35Z'
labels: []
dependencies: []
priority: high
ordinal: 69000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When a task reaches Done, the lead's thread should ask the user in a question card (the same card used for ask_user and design approval, see openspec/specs/user-questions) whether to archive the task. Accepting archives the lead thread and every thread it started, exactly as if the user had clicked Archive on the lead in the sidebar, and returns to the New thread screen. Today the lead can only archive its workers (archive_child_threads) and then asks the user to archive its own thread by hand.

Why the lead cannot simply do it: the app refuses an agent-requested archive of a thread that is running, waiting or has an open host dialog (archiveSessionIfIdle in packages/pi-sdk-driver/src/session-supervisor.ts, used by archiveIdleSession in apps/desktop/electron/workspace/app-store-workspace.ts). A lead that is asking a question is mid-turn, so it can never archive itself from a tool. The archive therefore has to be performed by the app, after the user answers.

Intended shape (to be confirmed in design):
- Code-driven, not instruction-driven: the lifecycle plugin raises the question itself when the stage is done and the lead's turn ends, so it does not depend on the lead remembering to ask. It asks once per task; Keep is remembered in the task state (.pi/task/state.json) and it does not ask again.
- Card text along the lines of 'Task done. Archive this thread and its N workers?' with Archive and Keep. The thread shows the waiting mark while the card is open.
- On Archive the app runs the user-level archive (archiveSession in app-store-workspace.ts, which already archives the thread's descendants via electron/workspace/archive-family.ts and selects the New thread view).
- The plugin has no way to ask the app to archive a thread today. A small channel is needed in the fork. Candidates: an event on the bus the desktop extension bridge already shares with extensions (packages/pi-sdk-driver/src/desktop-extension-bridge.ts uses createEventBus for view registration), or a built-in tool next to archive_child_threads in apps/desktop/electron/orchestration/orchestration-runtime.ts that only records the request and lets the app ask and act once the run has settled.
- Remove the lead prompt's 'ask the user to archive your thread from the sidebar' step once this works; keep 'merge only when the user says so'.

Must be verified before the design is approved (spike): (1) whether a dialog raised from the plugin's agent_end or turn-end handler keeps the run unsettled (tests/core/extension-continuation.spec.ts suggests it does), and whether the user-level archive works on a thread in that state or the question must be raised by the app after settlement; (2) that archiving the lead while its own card is open closes the card and leaves no pending dialog or stuck run; (3) what happens to a PR Babysitter scheduled task that targets an archived thread (today it keeps its schedule).

Out of scope: archiving without asking, and deleting worktrees or branches of the archived task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a lead's task reaches Done and its turn ends, a question card offers to archive the task, without the lead being told to ask
- [ ] #2 Accepting archives the lead and all threads it started and shows the New thread screen, the same result as Archive in the sidebar
- [ ] #3 Keep archives nothing and the question is not raised again for that task
- [ ] #4 The question is not raised for workers, for threads outside the lifecycle, or before the stage is done
- [ ] #5 No thread is left running or waiting after the archive, and no pending dialog remains
- [ ] #6 Every scenario in the OpenSpec change has a runnable check, including an end-to-end one in the app
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up 2026-12-06. OpenSpec change: offer-archive-on-done (worktree pi/this-question-is-m-e93f03, draft PR #19). Scope also removes the lead's worker-only archive question. Spike results are in the change's design.md.
<!-- SECTION:NOTES:END -->
