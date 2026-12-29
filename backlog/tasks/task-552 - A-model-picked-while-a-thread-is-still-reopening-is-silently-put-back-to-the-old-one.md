---
id: TASK-552
title: >-
  A model picked while a thread is still reopening is silently put back to the
  old one
status: To Do
assignee: []
created_date: '2026-12-29T20:24:25Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/309
priority: medium
type: bug
ordinal: 768000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When a thread is reopened, for example after a restart, jk puts its saved model back once the thread's extensions have loaded. A model picked while the thread is still reopening is overwritten by this, with no message.

Cause: commits f10dfa842 and fea32fed4 on jk. In packages/pi-sdk-driver/src/session-supervisor.ts, reopenRecordLocked puts the record in this.records before bindSessionRuntime, so ensureRecord hands it to a pick while the thread is still reopening. After binding, the put-back sees a model other than the saved one, sets the saved one again and records it. This can happen to any thread, not only to one with a late-registered provider.

Reproduced on 29 December 2026 at driver level, with a session_start handler that takes 1.5 seconds and a pick 0.3 seconds into openSession: the model is "new" right after the pick and "old" once the reopen ends, and the recorded changes are old, old, new, old. jk without PR #309 does the same. It is not yet known whether the app lets a user reach this, because the picker may not be usable while a thread reopens.

After PR #309 (TASK-423.9): the pick is recorded but the thread runs on the old model. The picker is then not on Default, so pi-gui does not change the model until the user picks again or chooses Default.

Idea, not tried: run the put-back only when chosenModelOf(session.sessionManager) is still empty or equal to the saved model.

The reproduction script is in the implementation notes.

Related tasks: TASK-423.9, TASK-470.12
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 It is known and noted here whether a user can pick a model in the app (desktop or phone) while a thread is reopening
- [ ] #2 A model picked while a thread is reopening is the model the thread runs on after the reopen ends
- [ ] #3 A reopened thread with no new pick still gets its saved model back, also from a late-registered provider
<!-- AC:END -->
