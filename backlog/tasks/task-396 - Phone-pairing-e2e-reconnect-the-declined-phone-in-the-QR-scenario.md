---
id: TASK-396
title: 'Phone pairing e2e: reconnect the declined phone in the QR scenario'
status: To Do
assignee: []
created_date: '2026-12-15T16:14:34Z'
labels:
  - remote
  - desktop
  - tests
dependencies: []
priority: low
type: task
ordinal: 479000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #152 (TASK-360.6, change desktop-phone-pairing): the Electron scenario 'a pairing code shows its payload and expiry and works once' (apps/desktop/tests/core/phone-pairing.spec.ts) omits an explicit reconnect of the first phone after Decline. The replacement/decline scenario and the Rust revoke test already cover refusal, so this is extra coverage.

Related tasks: TASK-360.6
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The QR scenario reconnects the declined phone and checks it is refused
<!-- AC:END -->
