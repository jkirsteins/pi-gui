---
id: TASK-470.19
title: >-
  A new thread sends one model request more than expected (probably a second
  title request)
status: To Do
assignee: []
created_date: '2026-12-30T12:58:05Z'
labels:
  - billing
  - testing
dependencies: []
parent_task_id: TASK-470
priority: medium
type: bug
ordinal: 782000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: on jk (commit 3bbe9bfdc), two core Electron tests fail because their fake model server gets one request more than expected. If the app really sends an extra request for each new thread, the user pays for it, on the plan or on the API key.

Found 2026-12-30 by the designer of TASK-470.7 (change first-run-model-setup), who ran both tests on unchanged jk and on a prototype. They fail the same way on both, so TASK-470.7 did not cause them. The machine was heavily loaded in these runs.

| Test | What it shows | Runs on jk | Runs on the prototype |
| --- | --- | --- | --- |
| apps/desktop/tests/core/auto-title-fallback.spec.ts:106 "an extension-provider thread gets a title from a fallback model" | two title requests, one expected | 1 of 1 failed | 1 of 1 failed |
| apps/desktop/tests/core/provider-api-keys.spec.ts:284 "a key changed in Settings is what API threads send with, without a restart" (test from TASK-470.3) | an extra request reaches the fake server | 2 of 2 failed | 2 of 2 failed (one run timed out instead) |

Not known: why the title request goes out twice, whether the extra request in the second test is also a title request, whether normal use outside the tests shows it, and which commit started it. It can be an app fault or two tests that are out of date.

Decided on the out-of-scope card (workflow lead, 2026-12-30): file it under this epic, because an extra title request means extra billed usage.

Related tasks: TASK-470.16 (small-model requests, including the thread title, follow the user's billing pick; same auto-title code, so both can be fixed together), TASK-364 (tests that fail on jk), TASK-470.3, TASK-470.7.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The cause of the extra request in each of the two tests is found and recorded in this task
- [ ] #2 A new thread sends at most one successful title request
- [ ] #3 Both tests pass on jk, or are changed with the reason recorded in this task
<!-- AC:END -->
