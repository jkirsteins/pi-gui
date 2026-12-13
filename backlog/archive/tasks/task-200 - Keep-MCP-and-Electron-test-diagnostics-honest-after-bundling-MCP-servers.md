---
id: TASK-200
title: Keep MCP and Electron test diagnostics honest after bundling MCP servers
status: To Do
assignee: []
created_date: '2026-12-07T00:06:58Z'
updated_date: '2026-12-13T17:33:00Z'
labels:
  - mcp
  - review-note
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/27
  - openspec/changes/bundle-mcp-servers-and-skills/
priority: low
type: chore
ordinal: 197000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #27 (bundle-mcp-servers-and-skills) that are not blocking but worth fixing. Each is a small, independent improvement found by the reviewer on 2026-12-06:
1. apps/desktop/tests/helpers/electron-app.ts: the 90 s grace after will-quit can hide a leaked child process (stdio MCP server, chrome-devtools-mcp, headless Chrome) that outlives the app and holds its output pipes. Log the process group listing whenever the grace path is taken.
2. packages/pi-sdk-driver/src/bundled-mcp.ts: bundled sign-in opens the authorization URL with pi's openBrowser directly, bypassing the app's openMcpSignInUrl guard (https or loopback only, copyable link when the browser fails). Use the app's opener so there is one policy.
3. apps/desktop/tests/core/bundled-mcp-servers.spec.ts: the switch-off test counts MCP requests from after the settled status, not from the click; take the count before the click.
4. apps/desktop/electron/mcp/mcp-status-owner.ts: configured and bundled reads share one Promise.all, so a failing bundled read (e.g. pi moves runtime.js) hides mcp.json rows too. Read them independently.
5. apps/desktop/scripts/run-core-spec.mjs: exits 0 when Playwright is ended by SIGINT, so an interrupted Verified-by run can report success. Exit non-zero for any signal.
6. Every MCP status read now connects to the three remote bundled servers and starts chrome-devtools-mcp, even for folders with no mcp.json. Consider caching or reading bundled state less often.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The Electron test harness logs the remaining process group when it waits past will-quit
- [ ] #2 Bundled MCP sign-in opens its URL through the app's MCP sign-in opener
- [ ] #3 The switch-off test counts MCP requests from before the switch is clicked
- [ ] #4 A failing bundled MCP read leaves mcp.json servers visible in Settings, covered by a unit test
- [ ] #5 run-core-spec.mjs exits non-zero when the test run is ended by any signal
- [ ] #6 Bundled MCP status reads are reduced or justified in a short note in the design docs
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:33:00Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
