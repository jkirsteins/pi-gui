---
id: TASK-555
title: >-
  Flaky unit test: checkpoint-store.spec.ts 2,000-file capture misses its 10 s
  limit on a busy machine
status: To Do
assignee: []
created_date: '2026-12-30T08:28:37Z'
labels:
  - tests
  - desktop
dependencies: []
priority: low
type: bug
ordinal: 773000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: the desktop unit test "reports default and extended capture budgets on a 2,000-file checkout" (`apps/desktop/tests/unit/checkpoint-store.spec.ts`, line 532) failed once in a local `pnpm check` on 2026-12-30. The spec passed on a re-run (22 passed, 1 skipped).

Cause: the test captures 2,000 files with `new TurnCheckpointStore(userData, { timeoutMs: 10_000 })` and needs that capture to be available. The 10 seconds are real time. The machine's load average was about 700, so the capture hit the limit. Several tasks often run checks on this machine at the same time, so it can come back.

Found during TASK-305.14 (pull request #321), which changes only `plugins/lifecycle` and `openspec/`, nothing in the desktop app.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test's result does not depend on how busy the machine is
<!-- AC:END -->
