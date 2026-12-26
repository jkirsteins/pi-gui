---
id: TASK-473.2
title: >-
  Standing guard: send acknowledgement budget tests on the shared fake host
  (desktop and phone)
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-26T03:42:45Z'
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
- [ ] #1 A desktop test fails when the sent message is not visible within 150 ms with main slowed by 2 s
- [ ] #2 A phone core test fails when a send shows no message while its reply is held
- [ ] #3 Both run in CI on every pull request
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 reshape: Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done. Uses the fake desktop host from TASK-473.17.
<!-- SECTION:NOTES:END -->
