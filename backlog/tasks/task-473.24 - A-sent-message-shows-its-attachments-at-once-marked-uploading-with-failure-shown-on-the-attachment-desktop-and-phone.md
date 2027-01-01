---
id: TASK-473.24
title: >-
  A sent message shows its attachments at once, marked uploading, with failure
  shown on the attachment (desktop and phone)
status: In Progress
assignee: []
created_date: '2026-12-26T07:59:37Z'
updated_date: '2027-01-01T03:03:34Z'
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
- [ ] #1 While a new thread is being set up, its first message shows its images and files with the text from the first moment, on desktop and phone, and they stay if setup fails
- [ ] #2 With the upload held, a message sent in an open thread on the phone shows its image within 150 ms, and each attachment is marked uploading with progress
- [ ] #3 When the desktop's copy takes over, the message and each attachment show exactly once, and the image does not disappear in between
- [ ] #4 A refused phone upload in an open thread leaves a failed message in its own thread, also when another thread is open, with text and attachments kept, the reason on the attachment that failed, and Retry and Edit
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-28 from TASK-473.3: when an attachment upload fails (desktop refuses it, for example "Image is larger than 10 MB", or the connection drops), the phone core's abort_upload (crates/pi-remote-core/src/uploads.rs) puts the attachments back but not the typed text, and if the user opened another thread meanwhile the attachments and the error are lost too. This path must end as a failed message in its own thread with its text and attachments kept and Retry (with TASK-473.7's failed-send rule), with a test.

OpenSpec change: sent-attachments-at-once. Scope confirmed by the user on 2027-01-01. Findings: in a new thread the attachments are missing because the setup view leaves them out, not because of an upload; the desktop has no upload step. Changed acceptance criteria: no 'uploading' mark on the desktop (back when the desktop sends to a remote computer); the phone's New thread sheet stays open with its upload progress and is not replaced by a local thread (back when waiting in the sheet bothers the user); no Retry for a thread whose setup failed (back when a first message is lost that way).
<!-- SECTION:NOTES:END -->
