---
id: TASK-258
title: New thread's model badge says "No models available" while pi starts
status: To Do
assignee: []
created_date: '2026-12-09T09:16:48Z'
labels:
  - desktop
  - ux
dependencies: []
references:
  - apps/desktop/src/features/threads/model-onboarding.ts
  - https://github.com/jkirsteins/pi-gui/pull/49
priority: low
type: bug
ordinal: 267000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: review note on TASK-147 (PR #49, round-3 confirmation). While the pi runtime starts, the New thread screen shows "Starting pi..." but its model badge still reads "No models available" (`model-onboarding.ts` around lines 33-41), which is wrong and contradicts the status line. The models are simply not known yet.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 While pi starts, New thread's model badge does not say No models available, and shows that pi is starting instead
- [ ] #2 Once pi is ready, the badge shows the models as before
- [ ] #3 A test with the runtime start gate held checks the badge text during startup and after release
<!-- AC:END -->
