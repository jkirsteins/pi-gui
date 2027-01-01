---
id: TASK-473.43
title: >-
  Phone: editing a queued message can also change its attachments, as on the
  desktop
status: To Do
assignee: []
created_date: '2027-01-01T06:29:55Z'
labels:
  - ios
  - remote
  - composer
dependencies:
  - TASK-473.23
  - TASK-473.24
parent_task_id: TASK-473
priority: low
type: enhancement
ordinal: 822000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's rule is that desktop and phone have the same functionality. After TASK-473.23, Edit of a queued message on the desktop moves its text and attachments into the input box, so both can be changed. On the phone, Edit moves only the text; the attachments stay on the queued message on the Mac, and nothing is lost, but the user cannot add or remove an attachment of a queued message from the phone. Cause: the Mac sends the phone only the number of attachments of a queued message, and the edit command carries only text. Decided in TASK-473.23 on 2027-01-01 (workflow lead) to keep the phone as is there and file this.
Scope: the phone shows a queued message's attachments when editing it (reusing the pictures TASK-473.24 brings to the phone), and the edit says which to keep, remove and add, uploading new ones; no attachment is lost on failure or cancel. Waits on TASK-473.23 and TASK-473.24.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On the phone, editing a queued message shows its attachments and lets the user remove or add one
- [ ] #2 A failed or cancelled edit keeps every attachment
- [ ] #3 The same shared-core tests run for desktop and phone
<!-- AC:END -->
