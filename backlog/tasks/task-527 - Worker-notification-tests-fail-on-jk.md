---
id: TASK-527
title: Worker notification tests fail on jk
status: To Do
assignee: []
created_date: '2026-12-28T17:57:56Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 737000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Two tests in `apps/desktop/tests/core/quiet-notifications.spec.ts` fail on plain `origin/jk`:
- "a worker's failed run sends nothing"
- "a worker's dialog sends nothing but stays in the worker thread"

Found while building PR #292 (phone-mcp-sign-in), which did not cause them. Find out whether the tests or the worker mute are wrong, and fix the failing side.

Related tasks: TASK-82, TASK-192.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Both tests pass on jk
<!-- AC:END -->
