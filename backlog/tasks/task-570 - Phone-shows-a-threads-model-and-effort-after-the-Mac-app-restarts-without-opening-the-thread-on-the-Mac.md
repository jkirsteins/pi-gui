---
id: TASK-570
title: >-
  Phone shows a thread's model and effort after the Mac app restarts, without
  opening the thread on the Mac
status: To Do
assignee: []
created_date: '2026-12-31T13:59:49Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 809000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After the Mac app restarts, the phone gets no model or effort for a thread until that thread is opened on the Mac. Opening it on the phone is not enough. A user who only has the phone then cannot see what a thread runs with. This affects normal threads and read-only threads (workers, helpers, workflow subtasks).

It was found while designing the OpenSpec change `phone-read-only-model-effort`, which adds model and effort chips to read-only threads on the phone. The user asked there: "Why can't I see the model and effort etc on read only threads?" That change edits only the phone screen, so after a Mac restart its chips stay missing until this is fixed.

Reproduced on 31 December 2026 with a real app and a test phone, on a normal thread: both values before the restart, none after it, both again after the thread was opened on the Mac. It was not run with a worker thread.

Observed cause: the desktop reads these values only when it opens the session (`ensureSessionReady` in `apps/desktop/electron/application/app-store.ts`). Opening a thread on the phone reads only the transcript.

Out of scope: showing context use on the phone.

Related tasks: TASK-552 (a model picked while a thread reopens is put back; a different problem in the same area).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a Mac app restart, a thread opened on the phone shows its saved model and effort without being opened on the Mac
- [ ] #2 This holds for a normal thread and for a read-only worker thread
- [ ] #3 An automated test covers the restart case
<!-- AC:END -->
