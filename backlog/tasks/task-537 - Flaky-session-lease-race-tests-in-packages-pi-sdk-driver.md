---
id: TASK-537
title: Flaky session lease race tests in packages/pi-sdk-driver
status: To Do
assignee: []
created_date: '2026-12-29T06:26:39Z'
labels:
  - testing
  - driver
dependencies: []
priority: medium
type: bug
ordinal: 753000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-473.27 implementer (PR #301, epic TASK-473) while running pnpm check. Two tests in packages/pi-sdk-driver fail only some of the time: "processes racing for an absent session lease" and "processes racing to take over a dead lease". One failed in the first run and both in a rerun; the other 375 tests in the package passed. PR #301 does not touch that package. Not yet checked on a clean jk. Flaky checks can block unrelated pull requests, and a real race in session lease handling could hide behind them.
Scope: reproduce on a clean jk, find whether the test or the lease code is wrong, and fix the cause (no added sleeps or longer timeouts). Related: TASK-364 (flaky desktop tests), TASK-520 (agent environment leaks; the catalog failures seen in the same run are that).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Both lease race tests pass 20 runs in a row on a clean jk checkout, or the real lease bug they expose is fixed with a test
- [ ] #2 The cause is recorded in this task
<!-- AC:END -->
