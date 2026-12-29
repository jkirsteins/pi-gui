---
id: TASK-456
title: >-
  Investigate the occasional failure of the New thread notice slot test "stays
  put when a model notice appears and goes away"
status: To Do
assignee: []
created_date: '2026-12-23T08:40:36Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/222
ordinal: 604000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Came from PR #222 (base `jk`, OpenSpec change `reserve-new-thread-notice-slot`): a review NOTE.

What: `apps/desktop/tests/core/new-thread-notice-slot.spec.ts`, scenario "the Start thread button stays put when a model notice appears and goes away", failed 2 times in 9 runs in one `--repeat-each=3 --workers=3` run, right after the first build. That run took 4.7 min, which points to machine load. Every later run passed: 3/3 alone, 12/12 repeated, and 9/9 at `--repeat-each=9 --workers=5` on the PR head during review. No cause was found. The review also found a separate gap: the sampler skipped frames where the button was missing. That gap does not explain the failures.

Why: an unexplained failure may be a real layout race on the New thread screen, or a flaky test that will fail CI at random.

Scope: reproduce the failure, find the cause, then fix the test or the layout. Out of scope: other notices and the composer error banner.

Run: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-notice-slot.spec.ts -g "appears and goes away" --repeat-each=9 --workers=5`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The cause of the failures is found and written down, or the failure cannot be reproduced in at least 50 runs under parallel load, and that result is recorded
- [ ] #2 If a cause is found, the test or the layout is fixed so the scenario passes reliably under parallel load
<!-- AC:END -->
