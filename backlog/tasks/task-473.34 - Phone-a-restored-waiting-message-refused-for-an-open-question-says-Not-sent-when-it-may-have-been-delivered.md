---
id: TASK-473.34
title: >-
  Phone: a restored waiting message refused for an open question says "Not sent"
  when it may have been delivered
status: To Do
assignee: []
created_date: '2026-12-28T19:05:38Z'
labels:
  - ios
  - remote
dependencies: []
parent_task_id: TASK-473
priority: low
type: bug
ordinal: 738000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: last blocking finding of TASK-473.13 (PR #291, commit c8bb668ea), accepted after its two fix rounds so the task could merge. Read in code, not run. All must hold: a waiting message reached a desktop of protocol version 16 or later; saving the "left the phone" note to the Keychain failed; iOS ended the app before the next save; the desktop was rolled back to a version older than 16; on reconnect the thread has an open question. Then the message comes back with "Not sent: the thread has an open question.", although the desktop may already have it. The approved design says "Not confirmed: the connection was lost.". With the wrong text the user may resend and the desktop runs it twice. Cause: the open-question check runs before the restored-message check, and the code that picks the reason does not treat a restored message as possibly sent.
Scope: the reason code treats a restored message as possibly sent, with a test that fails before the fix.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the case above the phone shows "Not confirmed: the connection was lost.", proven by a core test that fails before the fix
<!-- AC:END -->
