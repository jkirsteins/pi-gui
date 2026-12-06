---
id: TASK-104
title: Deferred tools found by tool_search are uncallable on claude-bridge models
status: To Do
assignee: []
created_date: '2026-12-06T15:44:17Z'
updated_date: '2026-12-06T15:46:26Z'
labels:
  - claude-bridge
  - tools
  - backlog
dependencies: []
references:
  - ~/.pi/agent/npm/node_modules/pi-claude-bridge/src/index.ts
  - ~/.pi/agent/npm/node_modules/pi-claude-bridge/src/skills.ts
priority: medium
type: bug
ordinal: 104000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On threads running through pi-claude-bridge (e.g. claude-bridge/claude-opus-5-5), tools that pi defers and exposes only through tool_search cannot be called. Seen with the backlog MCP: tool_search reports "Loaded ... available from your next call" for mcp__backlog__task_archive, and calling it fails with "No such tool available: mcp__backlog__task_archive". Agents then fall back to the backlog CLI. Same for other deferred backlog tools (task_delete, task_restore, milestone_*, document_*, get_backlog_instructions), so the lifecycle rule "read backlog://workflow/overview" also cannot be followed through MCP.

Reproduced 2026-12-06 in thread is-there-a-backlog-2429fd.

Two causes found:
1. Tool list frozen per Claude query. The bridge builds its in-process MCP server ("custom-tools") from context.tools only when a fresh query starts (pi-claude-bridge@0.13.2 src/index.ts, buildMcpServers at ~line 2030). Tool results within a turn are delivered into the parked query (tool-result route ~line 1889), so tools activated by tool_search mid-turn never reach Claude. pi's "next call" is still the same CC query.
2. Name mismatch. The bridge prefixes every pi tool as mcp__custom-tools__<pi name> (src/skills.ts MCP_TOOL_PREFIX), but tool_search reports the bare pi name (mcp__backlog__task_archive), which is never a valid name under the bridge. The correct name would be mcp__custom-tools__mcp__backlog__task_archive.

Not yet checked: whether the activated tools become callable on the next user turn (fresh query). Check that first; it decides whether the fix is "refresh tools mid-query" or something larger.

Possible fix locations: pi-claude-bridge (refresh/restart MCP tool list when context.tools changes, or advertise all tools up front), pi core tool_search (report provider-facing names), or a lifecycle-plugin workaround (always-load the backlog tools the prompts require).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On a claude-bridge thread, a backlog tool found via tool_search can be called successfully in the same turn, or tool_search clearly says when it becomes callable and under which name
- [ ] #2 The name tool_search reports is the name the model must use to call the tool on that provider
- [ ] #3 Lead threads can read the backlog workflow overview and archive tasks through MCP without falling back to the CLI
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checked 2026-12-06: on the next user turn the tools loaded by tool_search do show up, but only under the bridge-prefixed name (mcp__custom-tools__mcp__backlog__task_archive). Calling it with a fake ID reached the backlog server ("Task TASK-99999 not found."). So the bug is limited to the same turn: they can't be called in the turn where tool_search runs, and tool_search reports a name that doesn't work. The workaround is to run tool_search, end the turn, and call the tool on the next turn.
<!-- SECTION:NOTES:END -->
