---
id: TASK-519
title: >-
  Phone: workflow notice rows written by appendNote can be missing until the
  desktop opens the thread
status: To Do
assignee: []
created_date: '2026-12-27T14:24:34Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 726000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
What: the epic workflow owner writes notice rows into a workflow thread with the host `appendNote` (wired in apps/desktop/electron/application/app-store.ts). Like `appendQuestionRecord` before TASK-518, it writes through the driver without listening to the thread. Main only gets a thread's driver events while it listens (runtime-families.ts subscribe/watch), and the phone reads the transcript cache through `getThreadTranscript`, which loads once and never listens. So after a desktop start, or after the runtime process is lost, the phone can miss these rows until a desktop window opens the workflow thread.

Why: the phone shows an incomplete, stale workflow transcript.

Fix pattern: TASK-518 (change phone-card-context) calls `ensureSessionReady(ref, {refreshCommands:false})` before `appendQuestionRecord`. Do the same before `appendNote`, with a core Electron test like TASK-518's restart scenario in epic-workflow.spec.ts.

Found by the TASK-518 designer. Related tasks: TASK-518.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a desktop restart, a workflow notice row written while no window shows the thread reaches the phone without opening the thread on the desktop
<!-- AC:END -->
