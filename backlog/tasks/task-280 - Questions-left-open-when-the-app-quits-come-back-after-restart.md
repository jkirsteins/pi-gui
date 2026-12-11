---
id: TASK-280
title: Questions left open when the app quits come back after restart
status: In Progress
assignee: []
created_date: '2026-12-09T17:22:27Z'
updated_date: '2026-12-10T16:51:04Z'
labels:
  - question-cards
  - lifecycle
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/63
  - openspec/changes/keep-answered-cards-in-transcript
  - TASK-85
priority: medium
type: bug
ordinal: 289000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: if the user restarts pi-gui before answering a question card (ask_user, a set_stage approval, the merge card, the archive card, the setup offer), the card is gone after the restart. Nothing asks the question again, so the thread waits forever unless the user notices and types something.

Why it happens: a card is a host UI request held in memory by the runtime, inside a tool call waiting in `createDialogPromise` (packages/pi-sdk-driver/src/session-supervisor.ts; `PendingDialogs` in host-dialogs.ts after PR #63). When the app quits, the request is cancelled and the tool call ends. On the next start nothing restores it.

Context - builds on "Keep answered cards in transcript" (PR #63, https://github.com/jkirsteins/pi-gui/pull/63, OpenSpec change `keep-answered-cards-in-transcript`, in review when this task was created; it has no backlog task of its own). That PR writes every question card to the session file as `pi-gui.question` entries. A card still open at quit is shown after restart as a read-only record with the outcome "Closed without an answer". This task should start from that record, so do it after PR #63 is merged.

Possible approach (to decide in design):
- On startup, find question records with no outcome entry that were cut off by the app quitting (not closed by the user, Stop, archive or the extension).
- Either draw them again as live cards, with the answer sent to the thread as a new user message (the original tool call has already ended), or send the thread's agent one message saying its question was never answered and it must ask again.
- Approval cards from set_stage (design/plan approval, merge, archive) must not become approvals through a typed message. Re-asking through the agent, which calls set_stage again and runs the gate again, is probably the safe path for those.
- PR #63 may need a separate outcome such as "closed because the app quit" so these records can be told apart from other closes.

Related: TASK-85 (nudge a stalled lead, also after restart) covers only build, pr and review. It does not cover discuss and design, where approval cards appear.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A question card open in a thread when the app quits is asked again in that thread after the app restarts, without user input
- [ ] #2 An answer to the re-asked question reaches the thread's agent and the thread continues its work
- [ ] #3 A set_stage approval card open at quit is never treated as approved after restart unless the user approves a newly shown card
- [ ] #4 A question closed by the user, by Stop, by archiving or by its extension before the quit is not asked again
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: reask-cards-after-restart. Builds on PR #63 (merged 2026-12-10, ec87d767). Trigger incident: the TASK-281 epic stalled after an app restart at 13:28 UTC closed the open cards of the TASK-275, TASK-257 and TASK-279 leads; the workflow kept showing them as Running.
<!-- SECTION:NOTES:END -->
