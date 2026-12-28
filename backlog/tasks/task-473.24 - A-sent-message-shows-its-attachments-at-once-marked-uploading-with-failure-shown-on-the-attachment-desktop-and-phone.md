---
id: TASK-473.24
title: >-
  A sent message shows its attachments at once, marked uploading, with failure
  shown on the attachment (desktop and phone)
status: To Do
assignee: []
created_date: '2026-12-26T07:59:37Z'
updated_date: '2026-12-28T05:46:21Z'
labels:
  - desktop
  - ios
  - ux
  - composer
dependencies:
  - TASK-473.7
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 677000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user started a new thread with an image attached. The thread showed only the text message with no sign of the image; a few seconds later the image appeared, presumably when the upload finished. Nothing showed that an upload was running. Reported during TASK-473.5. TASK-473.7 covers the message text appearing at once; TASK-473.23 covers composer attachment chips before sending; neither covers attachments in an already-sent message.
Scope: in the shared client core (TASK-473.17), a sent message carries its attachments from the first moment, each shown as uploading (with progress if available) until confirmed; a failed upload shows on the attachment with Retry. Same behaviour on desktop and phone, including the first message of a new thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the upload held, a sent message shows its image attachment within 150 ms marked uploading, on desktop and phone, including the first message of a new thread
- [ ] #2 When the upload is confirmed, the attachment shows normally with no duplicate
- [ ] #3 A failed upload shows on the attachment with Retry
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-28 from TASK-473.3: when an attachment upload fails (desktop refuses it, for example "Image is larger than 10 MB", or the connection drops), the phone core's abort_upload (crates/pi-remote-core/src/uploads.rs) puts the attachments back but not the typed text, and if the user opened another thread meanwhile the attachments and the error are lost too. This path must end as a failed message in its own thread with its text and attachments kept and Retry (with TASK-473.7's failed-send rule), with a test.
<!-- SECTION:NOTES:END -->
