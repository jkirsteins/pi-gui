---
id: TASK-360.15
title: 'Self-hosting proof: a full pi-gui task run from the phone alone'
status: To Do
assignee: []
created_date: '2026-12-13T00:07:52Z'
updated_date: '2026-12-17T12:47:41Z'
labels:
  - remote
  - ios
dependencies:
  - TASK-360.14
parent_task_id: TASK-360
priority: medium
type: task
ordinal: 435000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Proves the MVP is enough to keep working away from the desk, and that the infrastructure is owned and reproducible from the repository.

Needs: the App Store release.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A complete pi-gui task (discuss, design approval, build, review, merge) is run with every user action taken from the App Store build, and the desktop transcript marks those messages as sent from the phone
- [ ] #2 From a clean checkout, the relay, the iOS release and the desktop release each deploy with one documented command on the publisher's accounts
- [ ] #3 Self-hosting docs let another user run the relay on their own Cloudflare account and point app and desktop at it, and focused unit tests prove both accept a custom relay URL
- [ ] #4 Every gap found during the proof is filed as a backlog task
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-17, for every future task in this epic: no end-to-end tests. Scenario checks are only focused tests on what the task changed: cargo tests, desktop unit tests, and Workers-runtime tests for the relay. No Electron e2e runs, no iOS simulator UI tests, no real-desktop or live-relay runs, and no screenshot checks. iOS visual work is checked by the user on the TestFlight build that every push to `jk` produces. If an existing e2e test fails, it is handled separately, not inside the task. Leads decline any design that needs an e2e check.
<!-- SECTION:NOTES:END -->
