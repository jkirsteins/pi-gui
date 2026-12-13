---
id: TASK-155
title: >-
  Test urgent send_message_to_thread to a thread in another project, and fix
  standDownTask JSDoc placement
status: To Do
assignee: []
created_date: '2026-12-06T21:23:34Z'
updated_date: '2026-12-13T17:30:17Z'
labels:
  - orchestration
dependencies: []
priority: low
type: chore
ordinal: 153000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes on PR #28 (TASK-87, change stop-babysitter-after-merge).

1. apps/desktop/electron/orchestration/app-store-orchestration.ts:989-995: urgent delivery to a thread in another project goes through deliverBackgroundInstruction with mode steer, and no test covers it. The only urgent test (stop-child-thread.spec.ts) uses a same-project child.
2. apps/desktop/electron/application/app-store.ts:1364-1372: the JSDoc for standDownTask sits above the appendStopNote JSDoc, so it documents the wrong method. Move it to standDownTask.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test sends an urgent message to a running thread in another project and asserts it is queued as steer
- [ ] #2 The standDownTask JSDoc sits directly above standDownTask
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:30:17Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
