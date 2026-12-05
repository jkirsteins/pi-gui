---
id: TASK-17
title: 'MCP servers: Vercel, Cloudflare, OpenRouter'
status: Done
assignee: []
created_date: '2026-12-05T18:01:23Z'
updated_date: '2026-12-05T19:20:07Z'
labels:
  - mcp
milestone: m-0
dependencies: []
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: chore
ordinal: 17000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: goal 2 of the design is MCP servers for Vercel, Cloudflare and OpenRouter, usable from both the pi CLI and pi-gui. They are not needed for working on the fork itself, but each is a single step, so they are in the MVP.

Decided:
- One shared config, `~/.pi/agent/mcp.json`, read by both the pi CLI and pi-gui:
  - `vercel` = `https://mcp.vercel.com`
  - `cloudflare` = `https://mcp.cloudflare.com/mcp`
  - `openrouter` = `https://mcp.openrouter.ai/mcp`
- All three use browser sign-in, which the user does once per machine with `/mcp login`. The sign-ins are the user's and cannot be automated; they go on the manual checklist in the setup doc.
- Tool exposure is set so tool definitions are found on demand instead of loaded into every thread. This is an anti-goal of the design: every thread paying the context cost of hundreds of MCP tool definitions.
- `mcp.json` holds no secrets, so it can later be linked or copied by an install script.

Things to know:
- OpenRouter's inference tools spend OpenRouter credit. Its sign-in creates a key with a spend cap the user can edit.
- Workers currently have everything the user has, including write access through the Vercel and Cloudflare servers and OpenRouter spend. Limits are a Later task (open question 1 of the design).
- MCP already worked on pi 1.4.0; the fork is now on 1.8.0.

Left to the builder: the exact exposure settings.

Design's done-when for this part: `pi mcp list` shows all three servers connected after sign-in.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pi mcp list shows vercel, cloudflare and openrouter (sign-in pending is expected before the user signs in)
- [ ] #2 After the user runs /mcp login for each, pi mcp list shows all three connected
- [ ] #3 ~/.pi/agent/mcp.json contains the three URLs and no token, key or secret value
- [ ] #4 A new pi thread's initial tool definitions do not include the three servers' tools; a tool from each is found on demand
- [ ] #5 After sign-in, a thread in pi-gui and a pi CLI session each answer one read-only question through each server
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. ~/.pi/agent/mcp.json has vercel, cloudflare and openrouter with deferred exposure. The three sign-ins (pi mcp login <name>) are the user's to do.
<!-- SECTION:FINAL_SUMMARY:END -->
