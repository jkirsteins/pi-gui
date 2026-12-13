---
id: TASK-78
title: 'Desktop core tests: app sometimes takes over 30 s to quit'
status: To Do
assignee: []
created_date: '2026-12-06T12:58:28Z'
updated_date: '2026-12-13T17:43:51Z'
labels:
  - tests
  - flaky
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/6
priority: medium
type: bug
ordinal: 77000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Seen while building and verifying mcp-sign-in-ui (PR #6). Core Electron tests now and then fail in teardown with "The app did not finish closing within 30 s of quitting, so it was killed", after every assertion passed. The last app output is before-quit, will-quit, and no child process is left. It happened in mcp-sign-in.spec.ts and in app-lifecycle.spec.ts "foreground test mode", which has no MCP servers. On this Mac, quit takes 13-15 s even with no folder open. A flaky teardown fails checks and CI runs for reasons unrelated to the change under test.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The cause of the slow quit is found and written in the task
- [ ] #2 With no folder open the app quits in under 5 s in the core test lane
- [ ] #3 app-lifecycle.spec.ts and mcp-sign-in.spec.ts pass 20 runs in a row with no quit timeout
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:43:51Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
