---
id: TASK-476
title: >-
  iOS quick-answer e2e: measure the 60 s answer limit from the tap and wait for
  the first answer
status: To Do
assignee: []
created_date: '2026-12-24T17:32:41Z'
labels: []
dependencies: []
priority: low
type: chore
ordinal: 654000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #238 (change phone-notification-quick-answers).

The scenario "a notification action answers its card from a cold launch" requires the first answer within 60 seconds of the tap. The harness in apps/desktop/tests/production/ios-app.spec.ts (~line 574) polls for up to 900 seconds from pairing instead. The UI test apps/ios/PiUITests/DesktopE2ETests+Notifications.swift (~line 86) sleeps a fixed time before the second action instead of waiting for the first answer.

Also, the rewritten last step (tap the follow-up notification, which opens the thread "Alpha") never passed locally.

Make the check measure from the tap, wait on the first answer, and make the follow-up tap step reliable.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The e2e fails when the first answer lands more than 60 seconds after the action tap
- [ ] #2 The UI test waits for the first answer before the second action, with no fixed sleep
- [ ] #3 The follow-up tap step opens the thread reliably on CI
<!-- AC:END -->
