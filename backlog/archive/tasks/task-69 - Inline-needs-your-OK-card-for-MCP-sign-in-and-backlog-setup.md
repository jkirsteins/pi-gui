---
id: TASK-69
title: Inline "needs your OK" card for MCP sign-in and backlog setup
status: Done
assignee: []
created_date: '2026-12-06T11:22:00Z'
updated_date: '2026-12-13T17:13:45Z'
labels:
  - mcp
  - backlog
dependencies: []
references:
  - openspec/changes/mcp-sign-in-ui/design.md
  - >-
    backlog/tasks/task-344 -
    Add-an-MCP-server-from-just-a-name-or-a-URL-a-cheap-model-works-out-the-setup-no-config-fields.md
  - >-
    backlog/tasks/task-350 -
    Rethink-MCP-add-and-sign-in-UX-from-first-principles-finish-setup-where-it-started-never-in-an-unrelated-thread.md
priority: high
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
- [ ] #5 When a thread's model calls backlog_init in a project with no backlog, the thread shows the same inline card (Set up / Not now) instead of a modal dialog
- [ ] #6 A request from a worker thread also shows in its lead thread or the sidebar, so it does not wait unseen
- [ ] #7 backlog_init never creates a backlog without the user's OK, including in a thread with no UI
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: TASK-344 (High) adds MCP servers from just a name or URL, worked out by a user-chosen cheap model. Its flow ends in a sign-in for OAuth servers and may ask for secrets, so the inline card built here should serve both.

2026-12-12: TASK-350 (High) rethinks MCP add and sign-in UX from first principles, after a sign-in card appeared in a thread unrelated to a newly added server. Settle this task's scope (when a thread may ask for sign-in) after TASK-350's UX pass.

Done: shipped by OpenSpec change mcp-inline-sign-in-card (PR #14); the backlog setup card exists as backlog_init's confirm card. Further MCP UX work is TASK-350.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-06T11:25:04Z

---

Backlog MCP interaction (checked 2026-12-06):
- The backlog MCP server is not in mcp.json. The lifecycle plugin registers it per session with `pi.registerMcpServer("backlog", ...)` (plugins/lifecycle/extensions/lifecycle.ts `registerBacklog`), only when the project has a backlog. It is a local stdio server with no sign-in, so it never shows as needs sign-in. `pi mcp list` does not load extensions, so the mcp-sign-in-ui badge and Settings list never include it.
- The 'set up a backlog' request already exists in this shape: the `backlog_init` tool, which the model calls when the user wants to keep an idea and the project has no backlog (prompt plugins/lifecycle/prompts/no-backlog.md). It asks with `ctx.ui.confirm`, which pi-gui shows as a modal dialog (apps/desktop/src/features/extensions/extension-session-ui.tsx), then runs `backlog init`, commits, and registers the server.
- Gaps: the ask is a modal, not an inline card; in a worker thread nobody watches, the confirm blocks until someone opens that thread; and with no UI (`!ctx.hasUI`) it sets up the backlog without asking.
- Option for the TASK-69 design: one inline 'needs your OK' card that MCP sign-in requests and backlog_init both use, with the same routing of worker requests to the lead thread or the sidebar.

---

created: 2026-12-06T11:31:38Z

---

2026-12-06: user agreed to widen this task to one shared inline card for both MCP sign-in requests and backlog_init (replacing its modal confirm), with worker requests surfaced to the lead thread or the sidebar. Acceptance criteria #5-#7 added.

---
<!-- COMMENTS:END -->
