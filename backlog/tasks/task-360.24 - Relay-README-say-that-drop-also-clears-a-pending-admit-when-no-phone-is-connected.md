---
id: TASK-360.24
title: >-
  Relay README: say that drop also clears a pending admit when no phone is
  connected
status: To Do
assignee: []
created_date: '2026-12-16T12:18:59Z'
labels:
  - remote
  - relay
  - docs
dependencies: []
parent_task_id: TASK-360
priority: low
type: docs
ordinal: 523000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the second review pass of PR #164 (TASK-360.16, relay App Attest). Review NOTE, not fixed in that PR.

apps/relay/README.md:26 (protocol item 7): the last sentence says that with no matching socket and no stored row, `drop` does nothing. Since review fix round 1, `drop` also clears the desktop's pending admit for that phone id, even when no socket or row matches. The amended relay spec intends this, and a local probe confirmed it. The README sentence should say so.

Related tasks: TASK-360.16
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 apps/relay/README.md says that drop ends a pending admit for that phone id even when no phone socket or stored key matches
<!-- AC:END -->
