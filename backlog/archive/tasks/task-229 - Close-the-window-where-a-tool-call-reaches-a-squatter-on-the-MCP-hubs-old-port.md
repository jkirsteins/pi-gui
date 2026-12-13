---
id: TASK-229
title: >-
  Close the window where a tool call reaches a squatter on the MCP hub's old
  port
status: To Do
assignee: []
created_date: '2026-12-07T16:16:08Z'
updated_date: '2026-12-13T17:33:59Z'
labels:
  - mcp
  - desktop
  - security
dependencies:
  - TASK-214
references:
  - apps/desktop/electron/mcp/shared-mcp-servers.ts
  - apps/desktop/electron/mcp/hub/mcp-hub-entry.ts
  - packages/pi-sdk-driver/src/bundled-mcp-extension.ts
  - openspec/changes/shared-mcp-servers/design.md
priority: low
type: bug
ordinal: 236000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-214 (OpenSpec change shared-mcp-servers, PR #50) runs pi-gui's local MCP servers behind one hub that listens on a localhost port. Review finding #2 of PR #50: if the hub crashes and another local program takes that port, a tool call made between the crash and the main process noticing the exit still goes to the old address, and its arguments (for example a URL or a backlog query) reach that program.

What PR #50 already does: the access token changes on every hub start, so a token sent in that window stops working. Sessions unregister their hub servers as soon as main sees the hub exit, and register the new address when the next hub is ready.

What is left: the few-millisecond window before main notices the exit. It needs a hub crash, a local program running as the user that grabs that exact port, and a tool call in the same instant. On 2026-12-07 the user decided to accept this window in TASK-214 and track it here.

Possible directions (not spiked): a transport with no reusable address, such as a Unix domain socket or a named pipe, if pi's MCP registration by URL can support one; or a check by the client that it is talking to the real hub (for example, the hub proves it knows a secret before the client sends the payload). Either needs a design check against pi's registerMcpServer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After the hub exits and another program listens on its old port, no tool call or its arguments reach that program, including a call made before pi-gui notices the exit
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:33:59Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
