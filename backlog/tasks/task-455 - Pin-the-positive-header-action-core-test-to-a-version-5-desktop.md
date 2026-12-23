---
id: TASK-455
title: Pin the positive header-action core test to a version 5 desktop
status: To Do
assignee: []
created_date: '2026-12-22T15:07:41Z'
labels:
  - phone
  - tests
dependencies: []
priority: low
type: task
ordinal: 602000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The core test `removes_ask_first_and_header_actions_need_an_online_version_5_desktop` (crates/pi-remote-core tests, from the phone-project-header-actions change) checks the success case with the default session range, which is now version 6 since PR #214 (phone New thread attachments, model and thinking) added protocol version 6. The failure case pins version 4. So a regression that requires version 6 for header actions still passes: the reviewer of PR #214 restricted header actions to v6 in a scratch copy, and the check still passed. Fix: pin the positive fixture to a version 5 desktop, so the test covers interoperability with v5 desktops as the base spec intends.

Raised as a review NOTE on PR #214 (outside its review bar). The product code is correct (PROJECT_ACTIONS_SINCE_VERSION = 5).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The positive header-action core test runs against a version 5 desktop and fails if header actions require version 6
<!-- AC:END -->
