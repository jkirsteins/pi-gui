---
id: TASK-385
title: >-
  readThreadMessageDetails accepts two present but empty sender thread ids as
  absent
status: To Do
assignee: []
created_date: '2026-12-14T22:45:54Z'
labels:
  - desktop
  - thread-messages
dependencies: []
priority: low
type: bug
ordinal: 466000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found as a NOTE in the review of PR #142 (TASK-376, change transcript-only-thread-messages).

packages/session-driver/src/thread-message.ts:55: design D1 allows the sender thread ids to be both non-empty or both absent. The boolean comparison also accepts two present but invalid ids (for example two empty strings) and treats them as absent. Normal app senders never write such details, so nothing breaks today.

To do: reject details whose sender ids are present but empty, and add a unit case.

Related tasks: TASK-376.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 readThreadMessageDetails returns undefined for details whose senderWorkspaceId and senderSessionId are both present but empty, covered by a unit test
<!-- AC:END -->
