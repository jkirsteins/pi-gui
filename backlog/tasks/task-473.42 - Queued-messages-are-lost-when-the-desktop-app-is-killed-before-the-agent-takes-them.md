---
id: TASK-473.42
title: >-
  Queued messages are lost when the desktop app is killed before the agent takes
  them
status: To Do
assignee: []
created_date: '2027-01-01T03:05:51Z'
labels:
  - desktop
  - ios
  - composer
  - bug
dependencies: []
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 817000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by TASK-473.23 (epic TASK-473). A message sent while the agent works is kept as queued only in the agent process's memory. If the desktop app is killed (crash of the whole app, forced quit) before the agent takes it, the message is lost silently. Only a paused thread's queue is saved. Known limit in TASK-473.7's design; not reported as seen. It matters more once TASK-473.23 shows queued messages in the transcript: a message the user saw there disappears after a restart. Breaks the epic's rules P4 (never a silent loss) and P5.
Scope: a queued message survives an app kill and restart, still marked Queued in the transcript, and goes to the agent once, in order; or, if it cannot be kept, it shows as failed with its text and Retry. Reuse how TASK-473.7 saves sent messages until pi has them. Related: TASK-473.7, TASK-473.23.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After an app kill with a queued message, the message shows again after the restart, queued or failed with its text, and is never lost silently
- [ ] #2 A queued message that survives is delivered to the agent once and in order
- [ ] #3 A test kills the app with a queued message and fails before the fix
<!-- AC:END -->
