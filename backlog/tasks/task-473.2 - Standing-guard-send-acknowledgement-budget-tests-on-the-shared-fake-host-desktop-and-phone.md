---
id: TASK-473.2
title: >-
  Standing guard: send acknowledgement budget tests on the shared fake host
  (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2027-01-01T02:55:20Z'
labels:
  - desktop
  - ios
  - testing
  - ux
dependencies:
  - TASK-473.7
  - TASK-473.8
parent_task_id: TASK-473
priority: medium
type: chore
ordinal: 639000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: lag-probe, lag-workload and render-scope measure lag but set no pass or fail budget for sending a message, so regressions in perceived latency go unnoticed. Last slice of TASK-473.
Scope: a spec capability (for example "local-feel") that states principles P1 to P9 of TASK-473 as requirements, with tests that fail when the send acknowledgement (message visible, composer cleared) takes over 150 ms with main slowed by 2 s, or when a phone send shows nothing while the demo reply is held; run in the regular CI checks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A desktop test fails when the sent message is not visible within 150 ms while main holds the send
- [x] #2 A phone core test fails when a send shows no message while its reply is held
- [x] #3 The shared core test runs in CI on every pull request
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 reshape: Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done. Uses the fake desktop host from TASK-473.17.

2026-12-31: closed with no code, decided by the user on a card. TASK-473.7 (PR #322) already has both tests: apps/desktop/tests/core/sent-messages.spec.ts ("a held message shows at once and the confirmed one takes its place", 150 ms while the send handler is held) and the shared core suite test a_sent_message_shows_once_in_every_order_of_updates, which runs for the phone core and the desktop window's core.

Dropped from the criteria: running the desktop window test in CI. No test that opens the desktop window runs on pull requests into jk, so a change that breaks how the window draws a sent message is not caught there; TASK-35 covers those tests in CI. Also dropped: slowing every other main call by 2 s in that test, and one spec that repeats principles P1 to P9, because the merged subtasks state their behaviour in their own specs.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed without a merge: TASK-473.7 already added both send tests, and the user chose to close this task with no code. The shared core test runs on every pull request; the desktop window test does not.
<!-- SECTION:FINAL_SUMMARY:END -->
