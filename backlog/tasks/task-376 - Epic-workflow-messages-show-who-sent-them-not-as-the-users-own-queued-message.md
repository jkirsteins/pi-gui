---
id: TASK-376
title: >-
  Epic workflow messages show who sent them, not as the user's own queued
  message
status: Done
assignee: []
created_date: '2026-12-14T12:40:39Z'
updated_date: '2026-12-15T10:32:48Z'
labels:
  - desktop
  - ux
  - composer
  - workflow
dependencies: []
references:
  - apps/desktop/electron/workflows/app-store-workflows.ts
  - apps/desktop/electron/application/app-store.ts
  - apps/desktop/electron/conversation/app-store-composer.ts
  - apps/desktop/src/features/conversation/queued-composer-messages.tsx
  - apps/desktop/src/features/conversation/thread-message-row.tsx
  - openspec/specs/thread-message-rows/spec.md
  - openspec/specs/epic-workflow/spec.md
  - https://github.com/jkirsteins/pi-gui/pull/86
priority: medium
type: bug
ordinal: 456000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in an epic workflow thread, pi-gui sends the workflow thread a message when a subtask lead asks a question with ask_user ("Subtask TASK-360.3 (...) of the epic workflow for TASK-360 asks a question with ask_user. Its lead waits for the answer. Question: ... Question id: ..."). It also sends one when a subtask ends without a merge. These messages show above the composer as an ordinary queued message, with Steer, Edit and Delete, and after delivery as the user's own chat bubble. So the user sees a long message they never wrote, as if they had sent it. That is confusing, and they can edit text the workflow depends on (for example the question id).

Seen on 2026-12-14 in the "Implement epic TASK-360" workflow thread: the TASK-360.3 relay Worker lead's question ("the design was not approved. What should change?") sat in the composer queue as a user message with Steer / Edit / Delete.

Cause found while filing: messages that one thread sends another with send_message_to_thread already carry thread-message metadata (`threadMessage`). The queue shows them as one muted "From thread ..." line without Edit, and the transcript shows them as collapsed rows (spec openspec/specs/thread-message-rows, PR #86, change collapse-thread-messages). The workflow owner does not use that path. `createWorkflowOwner` in apps/desktop/electron/application/app-store.ts wires `deliver` to `conversationOwner.deliverBackgroundInstruction(ref, text, { alwaysQueue: true })`, which queues plain text with no sender. `questionNotice` and `endingNotice` in apps/desktop/electron/workflows/app-store-workflows.ts go through it, so the renderer cannot tell them from what the user typed. The thread-message-rows spec already requires that the app decide the sender only from how it recorded the message, never from its text.

Scope: only the messages pi-gui sends to the epic workflow thread (subtask questions and subtask-ended notices). Other app-sent messages that also look like the user's own are out of scope here: the brief sent to a new subtask lead and the "pi-gui stopped while this thread waited for an answer" notice (cutOffQuestionsNotice).

Related tasks: TASK-349 (composer keeps showing a delivered queued message as pending; same queue component), TASK-219 (epic workflow, done), TASK-351 (sidebar quick answers).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A subtask question that the workflow sends to the workflow thread never shows in the queued message list or the composer; a running workflow thread is steered with it at once
- [ ] #2 After delivery, the subtask question shows in the workflow thread's transcript as a collapsed thread-message row whose sender names the epic workflow and the subtask, not as a user bubble, and expanding it shows the full text including the question id
- [ ] #3 A subtask-ended-without-merge notice to the workflow thread shows the same way: never in the queue or composer, a collapsed row in the transcript
- [ ] #4 The workflow lead still receives the full message text, and answer_subtask_question still works with the question id in it
- [ ] #5 A message the user types into the workflow thread still shows as the user's own queued row and bubble
- [ ] #6 The brief a new subtask lead gets and the 'pi-gui stopped while this thread waited for an answer' notice also show only as collapsed rows with an app sender ('From epic workflow <parent>', 'From pi-gui')
- [ ] #7 No send_message_to_thread message shows in the queued list or the composer; it steers a running thread at once, and the urgent option is gone
- [ ] #8 After a crash or Restart pi, a thread message the thread had not received yet is not moved into the composer; it goes with the thread's next run and is never sent on its own
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: transcript-only-thread-messages. Scope widened by the user on 2026-12-14: also the brief a new subtask lead gets and the cut-off questions notice (cutOffQuestionsNotice). Decisions: sender lines name the workflow ("From epic workflow TASK-360, subtask TASK-360.3", "From epic workflow TASK-360", "From pi-gui"), opening the real thread where one exists; every thread message (send_message_to_thread and app-sent) shows only in the transcript, never in the queued list or the composer, and steers a running thread at once (urgent option dropped); after a crash or Restart pi an undelivered thread message is held and sent with the thread's next run, never moved into the composer.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #142: https://github.com/jkirsteins/pi-gui/pull/142
<!-- SECTION:FINAL_SUMMARY:END -->
