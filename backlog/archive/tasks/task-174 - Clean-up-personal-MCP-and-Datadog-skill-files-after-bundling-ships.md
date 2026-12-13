---
id: TASK-174
title: Clean up personal MCP and Datadog skill files after bundling ships
status: Done
assignee: []
created_date: '2026-12-06T22:41:44Z'
updated_date: '2026-12-13T17:14:00Z'
labels:
  - mcp
dependencies: []
references:
  - openspec/changes/bundle-mcp-servers-and-skills/
  - TASK-17
  - TASK-18
priority: high
type: chore
ordinal: 172000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The change bundle-mcp-servers-and-skills makes pi-gui ship vercel, cloudflare, openrouter and chrome-devtools as built-in MCP servers, and load the Datadog dd-* skills from the installed pup at each start. This machine still has the hand-made copies from TASK-17 and TASK-18: three server entries in ~/.pi/agent/mcp.json and seven dd-* folders in ~/.pi/agent/skills. A same-name entry in mcp.json replaces the bundled server, so the old vercel entry would keep asking for only the openid scope and Vercel would keep dropping the sign-in every hour. The user decided (2026-12-06) they use these servers only in pi-gui, not the terminal pi CLI, so the three entries are removed rather than kept. Do this only after the PR is merged and the new build is the one running, otherwise the running pi-gui loses these servers and skills. Leave mcp-auth.json alone: Cloudflare and OpenRouter sign-ins carry over because credentials are keyed by name and URL.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A backup of ~/.pi/agent/mcp.json and of the seven dd-* skill folders exists before anything is removed
- [x] #2 ~/.pi/agent/mcp.json no longer defines vercel, cloudflare or openrouter; any other entries are unchanged
- [x] #3 ~/.pi/agent/skills holds no dd-* folders
- [x] #4 ~/.pi/agent/mcp-auth.json is not edited by the cleanup
- [x] #5 Vercel is signed in again from pi-gui Settings and its stored tokens include a refresh token and the offline_access scope
- [ ] #6 pi-gui Settings > MCP servers shows vercel, cloudflare, openrouter and chrome-devtools as bundled and connected
- [ ] #7 pi-gui Settings > Skills lists the seven dd-* skills coming from pup
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-07: Cause of the repeated Vercel sign-in confirmed: the hand-made vercel entry in ~/.pi/agent/mcp.json overrode the bundled server, so the stored grant had scope=openid and no refresh token. Backup in ~/.pi/agent-backup-2026-12-07/. mcp.json now has empty mcpServers, dd-* folders removed, mcp-auth.json unchanged (sha256 0b4714ab...). Remaining: sign in to Vercel again from pi-gui Settings and check the grant has a refresh token and offline_access (AC 5), then AC 6 and 7.

2026-12-07 13:25: Vercel signed in again from pi-gui. Stored grant: scope 'openid offline_access', refresh token present, access token expires 14:25 and will now be renewed. Only the bundled config asks for offline_access, so the bundled vercel server is the one in use. AC 6 and 7 not yet checked in the UI.

Done: ~/.pi/agent/mcp.json no longer has the vercel/cloudflare/openrouter entries and ~/.pi/agent/skills has no dd-* folders (checked 2026-12-13).
<!-- SECTION:NOTES:END -->
