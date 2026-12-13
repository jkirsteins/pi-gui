---
id: TASK-214
title: >-
  Run pi-gui's local MCP servers once per scope, started on first use, with no
  Dock icons
status: Done
assignee: []
created_date: '2026-12-07T12:39:04Z'
updated_date: '2026-12-13T17:14:15Z'
labels:
  - mcp
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/electron/mcp/bundled-mcp-servers.ts
  - packages/pi-sdk-driver/src/bundled-mcp-extension.ts
  - plugins/lifecycle/extensions/lifecycle.ts
documentation:
  - backlog/docs/doc-2 - Draft-OpenSpec-change-shared-mcp-servers-TASK-214.md
priority: high
type: feature
ordinal: 222000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: pi connects every enabled MCP server when each session starts (pi docs/mcp.md), whether or not the thread ever uses it. Under pi-gui that means one copy of each local server per open thread. Seen on 2026-12-07: 27 copies of the bundled chrome-devtools-mcp (about 2.3 GB) and 26 copies of the lifecycle's backlog MCP server (node wrapper plus native binary each, about 1-4 GB). Each chrome-devtools-mcp copy is launched with the app's main executable under ELECTRON_RUN_AS_NODE, which macOS registers as a Foreground app, so each shows as an "exec" icon in the Dock (the user saw a row of about 25).

Split out of TASK-147 (OpenSpec change pi-runtime-process) on 2026-12-07, by the user's decision, to land first: the fix does not need pi to move out of main. The full draft design (spikes, hub design, 24 scenarios with Verified by commands) is in the backlog document linked under Documentation; start the OpenSpec change `shared-mcp-servers` from it and re-check it against the code.

Decisions made with the user:
- pi-gui runs one MCP hub process (not tied to any pi runtime family). pi sessions reach shared servers through pi's existing registerMcpServer by localhost URL plus an access token; pi-sdk-driver stays thin, pi is not changed.
- Scope per server: app-wide for servers with no per-client state; per project for backlog (a worktree belongs to its project); per thread for the browser server, because one chrome-devtools-mcp process cannot keep clients apart (stdio, one client, one selected page, list_pages shows every page; spiked). Lead and workers must not share browser pages.
- Servers start on their first tool call and stop when idle (10 minutes, a constant). A thread that never calls a server starts nothing.
- Server processes never show in the Dock (spiked: launching with the Electron Helper executable gives UIElement instead of Foreground).
- In scope: pi-gui's bundled local servers and the lifecycle's backlog server (offered over pi's event bus; in plain pi without pi-gui the lifecycle starts it locally as today, so the lifecycle stays generic). Out of scope: remote bundled servers (Vercel, Cloudflare, OpenRouter) and the user's own mcp.json servers, which keep pi's behaviour.
- A shared browser with per-thread contexts behind a proxy is the follow-up spike TASK-215, not this task.
- No wall-clock checks: idle expiry and clocks are driven by test hooks.

TASK-147 keeps one cross-over scenario ("a family runtime crash leaves shared MCP servers and other families' calls working") and depends on this task for it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Several threads in several thread families that use the same app-wide server cause exactly one server process; a per-project server runs once per project, worktrees included
- [ ] #2 A thread that never calls a shared server starts no copy of it, and Settings still shows the server connected with its tool count
- [ ] #3 An idle shared server stops and starts again on its next call
- [ ] #4 Two threads using the browser server do not see each other's pages, including a lead and its own worker
- [ ] #5 Shared MCP server processes are not Foreground apps on macOS and show no Dock icon
- [ ] #6 A crashed shared server fails only its own waiting calls with an error naming it, and the next call starts it again; a crashed hub restarts at the same address
- [ ] #7 The hub refuses requests without its access token
- [ ] #8 Switching a bundled server off in Settings stops its running copies; MCP sign-in, thread MCP cards and mcp.json overrides of a bundled server keep working
- [ ] #9 In plain pi without pi-gui, the lifecycle's backlog server still starts locally as today
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-07: the draft in doc-2 has 23 scenarios, not 24: the family-crash cross-over scenario stayed in TASK-147's change. The draft's design (section 'Relation to TASK-147') adds a driver option `sharedMcpServer(name, scopeKey)`, a plain callback while the driver runs in main, which TASK-147 later turns into a runtime-to-main call; keep that seam.

OpenSpec change: shared-mcp-servers (openspec/changes/shared-mcp-servers/ in worktree implement-task-214-b17a4f). Design written 2026-12-07 from the TASK-147 draft, re-checked against the code; build gate passes.

Done: shipped by OpenSpec change shared-mcp-servers (PR #50, archived).
<!-- SECTION:NOTES:END -->
