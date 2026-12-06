---
id: TASK-174
title: Clean up personal MCP and Datadog skill files after bundling ships
status: To Do
assignee: []
created_date: '2026-12-06T22:41:44Z'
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
- [ ] #1 A backup of ~/.pi/agent/mcp.json and of the seven dd-* skill folders exists before anything is removed
- [ ] #2 ~/.pi/agent/mcp.json no longer defines vercel, cloudflare or openrouter; any other entries are unchanged
- [ ] #3 ~/.pi/agent/skills holds no dd-* folders
- [ ] #4 ~/.pi/agent/mcp-auth.json is not edited by the cleanup
- [ ] #5 Vercel is signed in again from pi-gui Settings and its stored tokens include a refresh token and the offline_access scope
- [ ] #6 pi-gui Settings > MCP servers shows vercel, cloudflare, openrouter and chrome-devtools as bundled and connected
- [ ] #7 pi-gui Settings > Skills lists the seven dd-* skills coming from pup
<!-- AC:END -->
