---
id: TASK-104
title: Deferred tools found by tool_search are uncallable on claude-bridge models
status: Done
assignee: []
created_date: '2026-12-06T15:44:17Z'
updated_date: '2026-12-13T12:10:17Z'
labels:
  - claude-bridge
  - tools
  - backlog
dependencies: []
references:
  - ~/.pi/agent/npm/node_modules/pi-claude-bridge/src/index.ts
  - ~/.pi/agent/npm/node_modules/pi-claude-bridge/src/skills.ts
priority: high
type: bug
ordinal: 104000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On threads running through pi-claude-bridge (e.g. claude-bridge/claude-opus-5-5), tools that pi defers and exposes only through tool_search cannot be called in the same turn. Seen with the backlog MCP: tool_search reports "Loaded ... available from your next call" for mcp__backlog__task_archive, and calling it fails with "No such tool available: mcp__backlog__task_archive". Agents then fall back to the backlog CLI. Same for other deferred backlog tools (task_delete, task_restore, milestone_*, document_*, get_backlog_instructions), so the lifecycle rule "read backlog://workflow/overview" also cannot be followed through MCP in the turn it is needed.

Reproduced 2026-12-06 in thread is-there-a-backlog-2429fd.

Two causes found:
1. Tool list frozen per Claude query. The bridge builds its in-process MCP server ("custom-tools") from context.tools only when a fresh query starts (pi-claude-bridge@0.13.2 src/index.ts, buildMcpServers at ~line 2030). Tool results within a turn are delivered into the parked query (tool-result route ~line 1889), so tools activated by tool_search mid-turn never reach Claude. pi's "next call" is still the same CC query.
2. Name mismatch. The bridge prefixes every pi tool as mcp__custom-tools__<pi name> (src/skills.ts MCP_TOOL_PREFIX), but tool_search reports the bare pi name (mcp__backlog__task_archive), which is never a valid name under the bridge. The correct name is mcp__custom-tools__mcp__backlog__task_archive.

Confirmed: on the next user turn (fresh query) the activated tools are callable under the prefixed name. See notes.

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

2026-12-11 (thread our-backlog-mcp-se-a8af00): agreed direction is a fix in the bridge for all MCP servers, not per-server workarounds. Preferred: give Claude Code every pi tool, deferred ones included, and let Claude Code's own native tool search defer and load them, so discovery happens API-side within one turn with one naming scheme. Fallback if Claude Code does not defer tools from an in-process SDK server: send MCP tools/list_changed when pi's active tool set changes and make tool_search report the name Claude can call. Carry as a change to patches/pi-claude-bridge@0.13.2.patch and offer upstream. Once fixed, drop the backlog server's list of 5 `direct` tools in plugins/lifecycle/extensions/lifecycle.ts. Start with a spike: does Claude Code (Agent SDK 0.3.321) defer tools from an in-process server? Evidence: last 10 days of logs show 10 failed `mcp__backlog__task_archive` calls and several workers skipping `get_backlog_instructions`; backlog server errors themselves were only 4, all bad arguments.

2026-12-13: picked up as OpenSpec change `fix-bridge-deferred-tools` (thread cloudflare-mcp-was-b160c2), following the 2026-12-11 agreed direction. Trigger: iOS Remote Control MVP Plan thread could not call mcp__cloudflare__* after tool_search loaded them. Reproduced again in the lead thread; codemode can call the same tools (pi side works). Upstream pi-claude-bridge 0.13.3 does not fix it. Note: user's ~/.pi/agent/settings.json installs its own npm:pi-claude-bridge@0.13.2, which replaces the bundled patched copy.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed in PR #121 (OpenSpec change fix-bridge-deferred-tools, archived 2026-12-13). The bundled pi-claude-bridge patch now adds tools that tool_search loads to Claude Code mid-turn: it updates the in-process server (add-only), sends tools/list_changed, waits for the re-list, and renames served `- <name>:` entries in tool_search results to the callable `mcp__custom-tools__<name>`. The lifecycle no longer always-loads 5 backlog tools; every backlog tool is deferred and the prompt says to load them with tool_search. Verified by real-binary tests against a fake API (packages/pi-sdk-driver/test/claude-bridge-deferred-tools.test.mts, claude-bridge-tool-server.test.mts) and plugins/lifecycle/test/backlog-mcp.test.ts. A user's own pi-claude-bridge installed via pi settings replaces the patched copy. Follow-up: TASK-362.
<!-- SECTION:FINAL_SUMMARY:END -->
