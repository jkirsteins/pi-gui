---
id: TASK-578
title: >-
  Transcript shows "New sub-thread ... running" while the helper's confirm card
  still waits
status: To Do
assignee: []
created_date: '2027-01-01T06:33:04Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 824000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: when a lead starts a helper with a chosen model or effort, the user gets a confirm card (added by pull request #341, OpenSpec change helper-thread-model-effort). While the card is open, the lead's transcript already shows the green row "New sub-thread <title>" with the state "running". No child thread exists then. It can look as if the helper started without the user's yes.

Found by the task lead of #341 in a screenshot of the real Electron app. The test apps/desktop/tests/core/helper-settings.spec.ts proves that no child exists while the card is open.

Likely cause, not checked: the row is drawn from the create_child_thread tool call, which is running while the lifecycle plugin's tool_call hook waits for the card. See apps/desktop/electron/conversation/app-store-timeline.ts (the createChildThreadToolName branch) and the transcript row in apps/desktop/src.

Proposal, not binding: show the row as waiting until the call's result names a child.

Out of scope: the gate itself, which works.

Related tasks: TASK-530 (transcript boxes for thread communication).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 While the confirm card for a helper is open, the transcript does not say that a sub-thread is running
<!-- AC:END -->
