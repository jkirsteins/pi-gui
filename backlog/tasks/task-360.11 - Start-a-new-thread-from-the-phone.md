---
id: TASK-360.11
title: Start a new thread from the phone
status: Done
assignee: []
created_date: '2026-12-13T00:07:41Z'
updated_date: '2026-12-18T08:45:26Z'
labels:
  - remote
  - ios
  - desktop
dependencies:
  - TASK-360.10
  - TASK-360.31
  - TASK-360.32
  - TASK-360.33
  - TASK-360.39
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 431000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
To keep working away from the desk the user must be able to begin new work, not only answer existing threads.

Needs: the TestFlight build (so this is built while dogfooding) and the desktop remote API.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 From the phone the user picks a project, chooses local or worktree and Spec or Plan, types the first message, and the thread starts on the desktop exactly as with the desktop New thread flow
- [ ] #2 The phone opens the new thread once it has started
- [ ] #3 A refused start shows the desktop's error on the phone and creates nothing
- [ ] #4 Focused tests cover every criterion above: desktop unit tests for the start validation and cargo tests for the phone core. No end-to-end or simulator UI tests
- [ ] #5 The phone's new-thread screen shows each project's workspace icon, like the desktop, with the desktop's fallback when a project has no icon or it cannot be shown
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-17, for every future task in this epic: no end-to-end tests. Scenario checks are only focused tests on what the task changed: cargo tests, desktop unit tests, and Workers-runtime tests for the relay. No Electron e2e runs, no iOS simulator UI tests, no real-desktop or live-relay runs, and no screenshot checks. iOS visual work is checked by the user on the TestFlight build that every push to `jk` produces. If an existing e2e test fails, it is handled separately, not inside the task. Leads decline any design that needs an e2e check.

OpenSpec change: phone-start-new-thread

Added by the user on 2026-12-18: "the new thread ui should make sure the workspace icons are visible on the phone." The protocol has no project icon today. The desktop sends the icon bytes over the encrypted channel (reusing TASK-360.33's paged image transfer), not a URL the phone fetches.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #194: https://github.com/jkirsteins/pi-gui/pull/194
<!-- SECTION:FINAL_SUMMARY:END -->
