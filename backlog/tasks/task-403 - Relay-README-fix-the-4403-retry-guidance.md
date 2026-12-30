---
id: TASK-403
title: 'Relay README: fix the 4403 retry guidance'
status: To Do
assignee: []
created_date: '2026-12-15T22:12:38Z'
labels:
  - remote
  - relay
  - docs
dependencies: []
priority: low
type: docs
ordinal: 494000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from TASK-360.17 (PR #156): apps/relay/README.md (close-code section, around line 36) says close code 4403 "another phone connected" stops automatic retries. The phone core and the relay-phone-handover design say a phone closed with 4403 keeps retrying with normal backoff and shows "in use elsewhere"; only 4409 "replaced" stops it. The README line is older than TASK-360.17 and was carried forward unchanged.

Fix: reword the README so 4403 matches the core's behaviour. If a test checks the README close-code table, keep it passing.

Related tasks: TASK-360.17, TASK-360.3
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The relay README describes 4403 as retried with normal backoff, matching crates/pi-remote-core, and the readme test still passes
<!-- AC:END -->
