---
id: TASK-473.23
title: >-
  Queued messages, attachments and typed card answers update at once (desktop
  and phone)
status: In Progress
assignee: []
created_date: '2026-12-26T03:55:58Z'
updated_date: '2027-01-01T06:30:26Z'
labels:
  - desktop
  - ios
  - ux
  - composer
dependencies:
  - TASK-473.17
  - TASK-473.7
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 676000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why (2026-12-26 follow-up audit, helper thread 750ae547):
- Delete, Steer and Edit of a queued message, and adding or removing an attachment, show nothing until main stores the change; Edit fills the composer only after main answers (use-session-composer.tsx:396-490).
- A question card answered with typed text stays on "Answering..." until the text is delivered into the turn, including session start when idle (app-store-composer.ts:1162-1178).
Scope: optimistic overlays in the shared client core for the queue list and attachment chips; a typed card answer hides the card at once and shows as a sending message (builds on TASK-473.7), restored on failure.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With removeQueuedComposerMessage held, the queued row is gone within 150 ms, on desktop and phone
- [ ] #2 With delivery held, a typed card answer hides the card and shows a sending message within 150 ms
- [ ] #3 A failure restores the previous state with a visible error
- [ ] #4 A message queued for the next turn moves into the transcript at once, marked as queued with its queue actions, on desktop and phone, and the separate queued list above the input box goes away
- [ ] #5 A typed card answer from the phone to an idle thread is confirmed once the thread took the text, not when the turn ends; a new card shown in that same turn can be answered from the phone
- [ ] #6 On the phone, a card answer (picked option, typed text or both) goes out at once and shows as pending until the desktop confirms it, and never blocks answering the next card
- [ ] #7 A card answer given on the phone with no connection waits, shows as pending, and goes out once after the reconnect if the card is still open; otherwise the phone says so and keeps the text
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-28 from TASK-349 (PR #289, found by its designer, not reported by a user): one rare race still loses the earlier draft. The user had a draft, opened the edit of a queued message, pressed Enter on the edit at the moment the agent took the queued message, and the edit's send then failed for another reason (for example an extension command refused in the queue). The edited text stays in the composer but the earlier draft is lost. Nothing is sent twice. TASK-349 left it because a fix needs a different way to track an accepted edit, too risky in its last fix round. When this task rebuilds queue edits in the shared core, keep the earlier draft in this case too (rule P5), with a test.

2026-12-30 workflow decision: TASK-473.7 was split by message state. Queued messages in the transcript (the user's SMS rule, extended to queued messages) move here from TASK-473.7, since this task already rebuilds the queue in the shared core. Remove TASK-473.7's interim sent-to-queued rule when doing it.

2026-12-31 from TASK-473.7 (read in the code, not reproduced): when an edit of a queued message with an image, or a command sent while an image is in the input box, fails to send, the put-back in app-store-composer.ts joins the old text with what the user typed but REPLACES the images, so an image pasted during the send is lost from the input box and the saved draft. Older than TASK-473.7; only queued-message edits and commands still use this put-back. When rebuilding queue edits here, join the images the same way as the text, also for a failed command, with a test (rule P5).

2026-12-31, reported by the user from the phone: "Why can't I send my answer ? I'm connected". The user's request: "Can we allow sending answers to the Mac immediately, and they show as pending until they can be confirmed ?" Asked whether to fix the cause separately first, the user said: "I'm happy to wait if that's simpler". So both parts belong here.

What happened (read in the code and the thread log, not reproduced yet): a card shown again after an app restart, so on an idle thread, was answered from the phone with typed text at 15:22:24. The turn this started showed a new card at 15:22:53. On that card the phone's Send stayed grey with a spinner, although connected. It was answered at 15:25:20.

Cause:
- Desktop: answerCardFromPhone -> answerCardAs -> deliverCardText (apps/desktop/electron/conversation/app-store-composer.ts) awaits submitComposerToSession. On an idle thread that ends in sendUserMessage, which awaits session.prompt, so the command_result goes out only when the whole turn ends. If the turn asks a new question, the turn and the phone wait for each other. submitPhoneMessage already avoids this for normal messages: it resolves through onOutcome once pi took the message.
- Phone core: command_pending in crates/pi-remote-core/src/app.rs counts every unanswered command of the open thread, also an answer to another card, and ComposerBar.swift disables Send while it is true. A reconnect clears it (connection.rs clears commands).

Proposal: confirm a typed card answer through onOutcome as submitPhoneMessage does, and let only an answer to the shown card block that card. PR #322 (TASK-473.7) does not change either cause.

Workaround until then: answer on the Mac, or close and reopen the phone app.

2027-01-01 OpenSpec change: instant-queue-and-card-answers. Confirmed understanding. User decisions: queued messages show in the transcript marked Queued, the separate list goes away; a phone card answer given with no connection waits and goes out after the reconnect. Not in scope: a waiting card answer that survives the end of the phone app, queue changes with no connection, TASK-473.6, TASK-473.24, TASK-473.41.

2027-01-01 Design approved, build started. Main decisions: queued rows follow the transcript in one core order; queue changes and card answers are pending entries in the shared core; the desktop confirms a phone card answer when the thread has taken it; protocol version 20 makes a repeated card answer safe. Merge order: TASK-473.6, this task, TASK-473.24.

2027-01-01 Decision (workflow thread, for the user): Edit of a queued message on the phone changes only the text, and the attachments stay with the message on the desktop, as today. The same Edit on both surfaces is its own subtask under TASK-473, after this task and TASK-473.24. Both specs corrected in af73a28bc after design approval: record this with amend_contract in the review stage.
<!-- SECTION:NOTES:END -->
