---
id: TASK-298
title: >-
  Workflow delivery test: prove a workflow message waits for the queue to
  confirm
status: To Do
assignee: []
created_date: '2026-12-10T07:58:29Z'
updated_date: '2026-12-13T17:35:15Z'
labels:
  - desktop
  - orchestration
  - tests
dependencies: []
references:
  - apps/desktop/tests/unit/workflow-delivery.spec.ts
  - https://github.com/jkirsteins/pi-gui/pull/69
priority: low
type: task
ordinal: 306000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the second review of PR #69 (TASK-290), finding 2 of "Fix round 2 at b1568a81" in that PR's .pi/task/review-log.md. Closed there by the user and moved here.

apps/desktop/tests/unit/workflow-delivery.spec.ts ("a workflow message is queued, also on an idle thread") makes the fake `replaceQueuedMessages` reject at once. A wrong version of the code that returns success before the queue confirms still passes the test. The reviewer showed this with an early-success mutant: it passed the checked-in assertions but wrongly returned success when the same "session closed" rejection was delayed. Current code handles the delayed case correctly. Evidence: /tmp/pi-pr69-review.K3h8CN/round2/ack-mutation and ack-control.

Fix: hold the fake queue's answer, assert that delivery is still pending, then resolve or reject it and assert the outcome.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test holds the fake queue's answer and asserts delivery is still pending before it is released
- [ ] #2 A delayed 'session closed' rejection makes delivery reject
- [ ] #3 A version of the code that returns before the queue confirms fails the test
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:35:15Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
