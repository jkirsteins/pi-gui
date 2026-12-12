---
id: TASK-358
title: >-
  Core e2e: fake backlog CLI cannot serve "mcp start", so an MCP card blocks
  sending
status: To Do
assignee: []
created_date: '2026-12-12T22:34:07Z'
labels:
  - tests
  - desktop
  - epic-workflow
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/117
  - apps/desktop/tests/helpers/backlog-fixtures.ts
  - apps/desktop/tests/core/epic-workflow.spec.ts
priority: medium
type: bug
ordinal: 416000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the implementer of TASK-300 (PR #117, https://github.com/jkirsteins/pi-gui/pull/117) on 2026-12-12.

In the core Electron e2e lane (PI_APP_TEST_LANE=core), the lifecycle plugin registers a "backlog" MCP server. The tests use a fake backlog CLI from apps/desktop/tests/helpers/backlog-fixtures.ts. That fake does not support `mcp start`, so the server fails with "fake backlog: unsupported arguments: mcp start". The app then shows an MCP card that blocks sending a message until the user clicks Skip.

The problem also happens on a clean origin/jk checkout: "the plan card makes the thread a workflow thread" in apps/desktop/tests/core/epic-workflow.spec.ts fails because of it.

PR #117 worked around it with a `skipMcpCard` helper in epic-workflow.spec.ts. The helper clicks Skip if the card is shown, and the PR calls it in `approveWorkflow` and in that test. "a lead thread shows no card and no waiting mark" in the same file still fails, probably for the same reason.

Fix it properly, either by making the fake backlog CLI serve `mcp start` or by having the core tests not register that MCP server. Then remove the `skipMcpCard` workaround.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The core e2e lane starts threads with no MCP card about the backlog server, so no test needs to click Skip
- [ ] #2 The skipMcpCard workaround in apps/desktop/tests/core/epic-workflow.spec.ts is removed and the whole epic-workflow.spec.ts core suite passes
<!-- AC:END -->
