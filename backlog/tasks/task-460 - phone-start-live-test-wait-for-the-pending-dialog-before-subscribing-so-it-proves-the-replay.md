---
id: TASK-460
title: >-
  phone-start-live test: wait for the pending dialog before subscribing, so it
  proves the replay
status: To Do
assignee: []
created_date: '2026-12-23T11:18:40Z'
labels:
  - tests
  - review-note
dependencies: []
priority: low
type: chore
ordinal: 609000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #221 (change phone-started-thread-live-events, "Live output for phone-started threads").

apps/desktop/tests/core/phone-start-live.spec.ts:192 (the "opening a thread the desktop missed" scenario) polls for the model's second request, not for the runtime to register the pending ask_user dialog. If the second reply reaches the runtime after the desktop subscribes, the test receives the original live question and does not exercise the pending-dialog replay in SessionSupervisor.subscribe. Not reproduced with a mutation.

Fix idea: wait on a signal that the runtime holds the pending dialog (for example a test hook or the session file's pi-gui.question entry) before opening the thread, and confirm by mutation (remove the replay) that the test then fails.
<!-- SECTION:DESCRIPTION:END -->
