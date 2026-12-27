---
id: TASK-473.20
title: >-
  No action waits for another: slow work leaves the app-wide action queue
  (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-26T03:54:01Z'
updated_date: '2026-12-26T12:42:49Z'
labels:
  - desktop
  - ios
  - ux
dependencies: []
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 673000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: apps/desktop/electron/windows/window-owner.ts:95 has one SerializedActionQueue for the whole app, across all windows and phone commands. runStateAction (:326-343) and register-desktop-ipc.ts:332-336 send almost every channel through it. Slow steps (stopping a run, git worktree work, session and runtime reloads) run inside the queue, so while an archive, fork, skill toggle or worktree removal runs, Start thread, model changes, settings, mark read, restore, queued-message edits and attachments all wait, on desktop and on the phone. Optimistic overlays look done but are not saved until the slow action ends. TASK-281.8 fixed only the select-thread case. Found by the 2026-12-26 follow-up audit (helper thread 750ae547).
Scope: the queue keeps only the state change; slow work runs outside it in the background. The same main-process path serves desktop and phone, so both benefit. Check: a step held inside a handler (not the slow-main hook, which delays before the handler) must not delay another action.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 While an archive's run-stop step is held inside its handler, Start thread shows its progress within 150 ms and a model pick is saved
- [x] #2 A phone command is not delayed by a held desktop action
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: slow-work-leaves-action-queue
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #263 merged. Slow steps of archive, fork, skill toggle, runtime reload and worktree removal run outside the app-wide action queue (lease pause/resume, per-workspace lanes), so Start thread, model picks and phone commands no longer wait. Phone archive of a thread still archiving is refused at once. Four review fix rounds hardened the lease: no wedged queue, hook errors reach their action, drafts and views selected during a pause are kept. Follow-ups: TASK-494, TASK-495.
<!-- SECTION:FINAL_SUMMARY:END -->
