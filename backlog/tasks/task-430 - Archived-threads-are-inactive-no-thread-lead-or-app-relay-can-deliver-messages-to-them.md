---
id: TASK-430
title: >-
  Archived threads are inactive: no thread, lead or app relay can deliver
  messages to them
status: To Do
assignee: []
created_date: '2026-12-16T16:53:40Z'
labels:
  - threads
  - messaging
dependencies: []
priority: medium
type: bug
ordinal: 535000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
An archived thread should be inactive, but other threads can still talk to it. In the TASK-360 epic, subtask leads message the workflow thread "Implement epic TASK-360" directly with send_message_to_thread, and the app relays each lead's ask_user question into it. Neither path checks whether the target thread is archived. The app's question relay in the epic workflow code has no archive check at all. Sending to an archived thread does not restore it (only a message the user types does), so the message sits in a hidden thread. The sender believes it was delivered, and an answer the lead waits for may never come. This happened after the user archived the TASK-360 workflow thread by mistake on 2026-12-16.

Related tasks: TASK-203 (archived threads are never woken), TASK-233 (phantom queued copy after archive), TASK-128 (archiving a running thread family).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 send_message_to_thread to an archived thread is refused, the thread is not changed and the refusal says the target is archived
- [ ] #2 The app does not relay a lead's question or any other notice into an archived workflow thread; the lead's question stays open and is relayed once the thread is restored
- [ ] #3 A message the user types into an archived thread still restores it, as today
- [ ] #4 Automated tests cover an agent send to an archived thread and a question relay while the workflow thread is archived
<!-- AC:END -->
