---
id: TASK-549
title: >-
  Messages sent during a model or effort change: queued ones can use the old
  model, and a change that never ends blocks them
status: To Do
assignee: []
created_date: '2026-12-29T18:24:53Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/309
priority: medium
type: bug
ordinal: 765000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Two problems with messages sent while a thread's model or effort change is still running. Both were found by reading code on jk (403739a7c) during the review of PR #309, and were not reproduced in the running app. PR #309 does not cause them. Line numbers are from that commit.

1. A queued message can use the old model or effort. When a queued message starts (after Resume or at the end of a turn), packages/pi-sdk-driver/src/session-supervisor.ts:2313 calls sendReadyMessage without waiting for the pending changes in pickChains. The app sends queued messages through replaceQueuedMessages (apps/desktop/electron/conversation/app-store-composer.ts:1133), which does not wait either. A message sent directly to an idle thread does wait.

2. A change that never ends blocks the thread's later messages. session-supervisor.ts:1490 and :1513 make a message wait for the change, and :2727 waits for the extensions' model_select handlers with no time limit. app-store-composer.ts:1912 clears the draft before :1932 sends, so the message looks sent.

Related tasks: TASK-423.9
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A queued message that starts while a model or effort change is running uses the new model and effort
- [ ] #2 A model or effort change that never ends does not hold back the thread's later messages forever, and the user sees what happened
- [ ] #3 A message held back by such a change is not lost
<!-- AC:END -->
