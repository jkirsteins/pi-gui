---
id: TASK-69
title: Agent-requested MCP sign-in with an inline Authorize card
status: To Do
assignee: []
created_date: '2026-12-06T11:22:00Z'
labels:
  - mcp
dependencies: []
references:
  - openspec/changes/mcp-sign-in-ui/design.md
priority: medium
type: feature
ordinal: 68000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: an on-demand entry point for MCP sign-in, in addition to the Settings page and sidebar badge from the change mcp-sign-in-ui (PR #6). When the model needs a server that is not signed in, it asks for sign-in, and the thread shows an inline card with an Authorize button. The user clicks it without leaving the thread.

Checked on pi 1.8.0 (2026-12-06):
- pi's system prompt section `mcp_servers` lists every enabled server with deferred or codemode exposure, by namespace and description, whatever its sign-in state (`renderServersSection` in dist/extensions/mcp/index.js). So the model knows `mcp__vercel` exists, but is not told it needs sign-in.
- A signed-out server has no tools: tool_search answers "No matching tools found." (spike in /tmp/mcp-turn-spike). The model has no tool to ask for sign-in and usually gives up or guesses.
- After a sign-in, an open thread with deferred exposure reaches the tools on its next tool_search, so the rest of the turn can continue after the card is approved.

Rough approach (to settle in the design):
- A pi-gui built-in tool, e.g. `request_mcp_sign_in(server, reason)`, exposed only while some server needs sign-in, or a note in the system prompt naming signed-out servers.
- The tool shows an inline card (Authorize / Not now) using pi-gui's existing extension-card support, runs the same main-process sign-in as mcp-sign-in-ui, and returns connected / declined / failed to the model.
- Reuse the main-process MCP state and `pi mcp login` runner from mcp-sign-in-ui; do not fork pi.

Open questions: whether the tool blocks the turn while waiting, or ends the turn and the card resumes it; how worker threads (no person watching) surface the request, for example by forwarding it to the lead thread or the badge.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a thread's model calls the sign-in request for a server that needs sign-in, the thread shows an inline card naming the server with Authorize and Not now
- [ ] #2 Clicking Authorize signs in through the same flow as Settings, and the model gets back that the server is connected and can call its tools in the same turn
- [ ] #3 Clicking Not now returns a declined result to the model and the server stays signed out
- [ ] #4 The request is not offered to the model when no server needs sign-in
<!-- AC:END -->
