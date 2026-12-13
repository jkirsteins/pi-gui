---
id: TASK-358
title: >-
  Core e2e: fake backlog CLI cannot serve "mcp start", so an MCP card blocks
  sending
status: To Do
assignee: []
created_date: '2026-12-12T22:34:07Z'
updated_date: '2026-12-13T17:44:25Z'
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PR #112 (TASK-204.9, merged) added a spec-local `makeBacklogMcpHealthy` to setup() in apps/desktop/tests/core/epic-workflow.spec.ts. It is a stand-in backlog CLI wrapper that serves a minimal stdio MCP server for `mcp start`. It also removed `skipMcpCard` and its 2 call sites, and the whole file passes 18/18. AC #2 is effectively met for that file. AC #1 (no backlog MCP card anywhere in the core lane) is still open: the fix is not in the shared backlog-fixtures.ts, so other specs that use the fake backlog do not have it yet.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:44:25Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
