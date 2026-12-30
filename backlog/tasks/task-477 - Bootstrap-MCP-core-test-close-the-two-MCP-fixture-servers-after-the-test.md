---
id: TASK-477
title: 'Bootstrap MCP core test: close the two MCP fixture servers after the test'
status: To Do
assignee: []
created_date: '2026-12-24T19:55:50Z'
labels:
  - desktop
  - tests
dependencies: []
priority: low
ordinal: 655000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #244 (TASK-347.3, change bootstrap-agent): apps/desktop/tests/core/new-project.spec.ts (MCP test around line 358) starts two listening fixture MCP servers but only closes the Electron rig; neither server's close() is called, so both listeners stay open until the test worker exits. Close them in a finally/afterEach.

Related tasks: TASK-347.3
<!-- SECTION:DESCRIPTION:END -->
