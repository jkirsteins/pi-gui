---
id: TASK-191
title: >-
  Quiet notifications: restart test should confirm the worker's notice actually
  fired
status: To Do
assignee: []
created_date: '2026-12-06T23:50:55Z'
labels:
  - notifications
  - tests
dependencies: []
priority: low
type: chore
ordinal: 188000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE on PR #38 (TASK-82, change quiet-notifications). The core test "a worker stays silent after a restart" in apps/desktop/tests/core/quiet-notifications.spec.ts never confirms that the worker's error notice was emitted after the restart, so an emit that silently did nothing would also pass. A mutation that removes the session_start mute does make it fail today, so it is effective, but it should also assert the notice reached the app state.
<!-- SECTION:DESCRIPTION:END -->
