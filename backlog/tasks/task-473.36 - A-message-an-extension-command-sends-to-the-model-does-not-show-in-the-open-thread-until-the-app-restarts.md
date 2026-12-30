---
id: TASK-473.36
title: >-
  A message an extension command sends to the model does not show in the open
  thread until the app restarts
status: To Do
assignee: []
created_date: '2026-12-30T07:50:02Z'
labels:
  - desktop
  - transcript
  - extensions
  - bug
dependencies: []
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 772000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-473.35 designer (epic TASK-473) with a small test extension. An extension can add a slash command that sends a message to the model as if the user typed it. That message does not appear in the open thread; only the model's reply does. It shows after an app restart. Happens with and without the /tree fix, so TASK-473.35 does not cause it. Exact cause in the code is unknown. This breaks the epic's rule that the screen shows what pi has (P4, P7). Not checked on the phone.
Scope: reproduce with a test extension, find where the extension-sent user message is missed in the live transcript update, and show it in the open thread at once on desktop and phone (fix in the shared core or main, per P12).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A message sent by an extension command shows in the open thread before the model's reply, without a restart, on desktop and phone
- [ ] #2 A test with a small extension command fails before the fix
<!-- AC:END -->
