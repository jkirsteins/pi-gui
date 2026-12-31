---
id: TASK-473.23
title: >-
  Queued messages, attachments and typed card answers update at once (desktop
  and phone)
status: To Do
assignee: []
created_date: '2026-12-26T03:55:58Z'
updated_date: '2026-12-31T03:14:46Z'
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
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-28 from TASK-349 (PR #289, found by its designer, not reported by a user): one rare race still loses the earlier draft. The user had a draft, opened the edit of a queued message, pressed Enter on the edit at the moment the agent took the queued message, and the edit's send then failed for another reason (for example an extension command refused in the queue). The edited text stays in the composer but the earlier draft is lost. Nothing is sent twice. TASK-349 left it because a fix needs a different way to track an accepted edit, too risky in its last fix round. When this task rebuilds queue edits in the shared core, keep the earlier draft in this case too (rule P5), with a test.

2026-12-30 workflow decision: TASK-473.7 was split by message state. Queued messages in the transcript (the user's SMS rule, extended to queued messages) move here from TASK-473.7, since this task already rebuilds the queue in the shared core. Remove TASK-473.7's interim sent-to-queued rule when doing it.

2026-12-31 from TASK-473.7 (read in the code, not reproduced): when an edit of a queued message with an image, or a command sent while an image is in the input box, fails to send, the put-back in app-store-composer.ts joins the old text with what the user typed but REPLACES the images, so an image pasted during the send is lost from the input box and the saved draft. Older than TASK-473.7; only queued-message edits and commands still use this put-back. When rebuilding queue edits here, join the images the same way as the text, also for a failed command, with a test (rule P5).
<!-- SECTION:NOTES:END -->
