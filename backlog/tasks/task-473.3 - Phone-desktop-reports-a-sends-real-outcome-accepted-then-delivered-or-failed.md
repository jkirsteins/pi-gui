---
id: TASK-473.3
title: >-
  Phone: desktop reports a send's real outcome (accepted, then delivered or
  failed)
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-24T10:09:15Z'
labels:
  - remote
  - desktop
  - ios
dependencies:
  - TASK-473.12
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 640000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: handlePhoneCommand (apps/desktop/electron/remote/phone-commands.ts) sends command_result ok before submit starts. A later failure is only console.error'd; withSessionError stores it as a desktop session error that is not projected to the phone. Queued follow-ups are not in the phone projection (phone-projection.ts). The phone therefore believes every send succeeded.
Scope: answer the command only once the submit was accepted (queued or turn started), and send a later delivered or failed message keyed by client id; project queued messages to the phone. Needs a remote protocol version bump (coordinate with TASK-463). Depends on the client message id slice.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A failing submit on the desktop produces a failed result on the phone for that message
- [ ] #2 A queued follow-up shows in the phone's projection of the thread
- [ ] #3 command_result ok is sent only after the desktop accepted the message
<!-- AC:END -->
