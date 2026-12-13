---
id: TASK-131
title: >-
  send_message_to_thread: a start timeout reports failure while the delivery
  still goes through
status: To Do
assignee: []
created_date: '2026-12-06T18:58:16Z'
updated_date: '2026-12-13T17:20:28Z'
labels:
  - orchestration
dependencies: []
priority: low
type: bug
ordinal: 131000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #22 (OpenSpec change send-message-returns-on-delivery).

launchPromptDelivery applies the 10 s CHILD_START_TIMEOUT_MS to every message sent to an idle recipient. If the recipient's send waits longer (for example, settleReloadsBeforeSend waiting on an extension reload or command), the sender gets a timeout error while the delivery continues in the background and runs later. A retry then duplicates the message.

create_child_thread has the same trade-off, but the recipients here are long-lived threads, so it matters more. Options: report "pending" instead of failing on timeout, or cancel the delivery when it times out.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the start acknowledgement times out, the sender is not told the message failed while it is still being delivered
- [ ] #2 A test with a recipient whose send is held past the timeout checks the result and that the message is delivered exactly once
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:20:28Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-271, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
