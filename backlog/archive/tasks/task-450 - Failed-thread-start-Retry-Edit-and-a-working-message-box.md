---
id: TASK-450
title: 'Failed thread start: Retry, Edit and a working message box'
status: To Do
assignee: []
created_date: '2026-12-22T03:26:22Z'
updated_date: '2026-12-26T03:09:21Z'
labels:
  - desktop
  - ux
dependencies:
  - TASK-281.24
parent_task_id: TASK-473
priority: medium
type: feature
ordinal: 597000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up to TASK-281.24 (OpenSpec change instant-new-thread-start). That change makes a new thread register and open at once on desktop and phone, with setup steps inline. When setup fails, the starting thread stays, marked failed, with its steps, the error and the prompt, and a Dismiss button on the desktop. It has no recovery actions.

The user asked (in the older design thread "[Design] Instant new-thread start", worktree when-i-type-a-new-2c7d74, closed in favour of TASK-281.24) that a failed start thread offer:
- Retry: start again with the same input (project, environment, prompt, attachments, model, flags).
- Edit: put the prompt (and attachments) back into New thread.
- A working message box in the failed thread, so the AI can help fix the problem (that thread suggested a helper session in the main checkout).

Scope to decide in design: desktop only or also the phone.

Related tasks: TASK-281.24, TASK-360.11.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A failed starting thread has a Retry action that starts the thread again with the same input
- [ ] #2 A failed starting thread has an Edit action that restores the prompt into New thread
- [ ] #3 A failed starting thread has a message box that starts a session able to help with the failure
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Lifecycle task "Failed start recovery" was dropped: user dropped it: out of scope for the UI responsiveness epic
<!-- SECTION:NOTES:END -->
