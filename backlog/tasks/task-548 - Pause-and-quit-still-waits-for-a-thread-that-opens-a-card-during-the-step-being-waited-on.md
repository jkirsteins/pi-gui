---
id: TASK-548
title: >-
  Pause and quit still waits for a thread that opens a card during the step
  being waited on
status: To Do
assignee: []
created_date: '2026-12-29T17:54:29Z'
labels:
  - quit
  - thread-pause
dependencies: []
priority: low
type: bug
ordinal: 764000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: Pause and quit takes a snapshot of the working threads (running, no open card) and waits for them to finish their step. If one of those threads opens a question card during that step, it keeps blocking the quit, because quitWaitRemaining (apps/desktop/electron/application/app-store.ts, around line 3124 on PR #177) checks only the running status. The user must answer the card or press Quit now.

Source: reviewer NOTE on PR #177, change resume-only-interrupted-threads. The approved design deliberately left quitWaitRemaining unchanged.

Proposal (not binding): quitWaitRemaining also treats a thread with an open dialog as done waiting, the same way the initial snapshot does.
<!-- SECTION:DESCRIPTION:END -->
