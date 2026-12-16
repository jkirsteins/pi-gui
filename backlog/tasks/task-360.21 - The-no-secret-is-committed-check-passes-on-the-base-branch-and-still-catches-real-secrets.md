---
id: TASK-360.21
title: >-
  The "no secret is committed" check passes on the base branch and still catches
  real secrets
status: To Do
assignee: []
created_date: '2026-12-16T10:32:14Z'
labels:
  - remote
  - security
  - tooling
dependencies: []
parent_task_id: TASK-360
priority: medium
type: bug
ordinal: 512000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the TASK-360.16 implementer on 2026-12-16. TASK-360.1 added the check "no APNs key, device token or bearer secret is committed" in `scripts/remote-architecture-doc.test.mjs`. It scans the repository for long hex runs that look like secrets. It already fails on the base branch `jk`, because it finds runs of 100+ hex digits in:
- `crates/pi-remote-protocol/tests/pairing.rs` (a protocol test vector from TASK-360.2)
- an archived OpenSpec `tasks.md`

These are most likely test data, not secrets. Each hit must be checked. Then either narrow the check, for example with an allow-list of known test vectors or by excluding archived OpenSpec changes, or store the test data in a form that does not look like a secret.

A guard that always fails hides real committed secrets. This epic handles an APNs key, device tokens and bearer secrets, so the guard must be trustworthy before the App Store release. The user chose to file this. It is not yet part of the running workflow.

Related tasks: TASK-360.1, TASK-360.2, TASK-360.13, TASK-360.16
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every current hit of the check is looked at, and the record says whether it is test data or a secret
- [ ] #2 The check passes on the base branch
- [ ] #3 The check still fails when a planted APNs-key-like PEM, a 64-hex device token or a bearer secret is added outside the allowed test data, proven by a test
<!-- AC:END -->
