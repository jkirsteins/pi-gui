---
id: TASK-405
title: >-
  iOS app: report Keychain save and delete failures to the core instead of
  acknowledging success
status: To Do
assignee: []
created_date: '2026-12-16T04:04:38Z'
labels:
  - remote
  - ios
dependencies: []
priority: low
type: bug
ordinal: 496000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from TASK-360.8 (PR #159, iOS app walking skeleton).

apps/ios/Pi/Shell/Keychain.swift stores the pairing credentials as a device-only Keychain item, and the revoke path calls delete. But both Keychain mutations (save and delete) discard their OSStatus, and apps/ios/Pi/Shell/CoreShell.swift always answers the core's storage effect with `.done`. So a Keychain service failure during save or deletion is invisible: after a failed save the next launch would need pairing again, and after a failed delete a revoked phone's credentials stay on the device. The relaunch check in TASK-360.8 proves normal persistence only.

Wanted: the shell reports a storage failure to the core through the storage effect's output, and the core handles it (for example shows an error, or retries the delete). Covered by a check that injects a Keychain failure.

Related tasks: TASK-360.8, TASK-360.13 (remote access hardening).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A failed Keychain save or delete reaches the core as a failure, not as success, and a check with an injected Keychain failure proves it
<!-- AC:END -->
