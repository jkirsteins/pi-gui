---
id: TASK-211
title: Bundled MCP servers show up as Dock icons on macOS
status: Done
assignee: []
created_date: '2026-12-07T12:24:32Z'
updated_date: '2026-12-13T17:14:07Z'
labels: []
dependencies: []
ordinal: 217000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Every thread that starts the bundled chrome-devtools MCP server adds an icon to the Dock: a generic 'exec' icon whose tooltip says pi-gui. On 2026-12-07 there were 26 of them, one per live thread, all direct children of the app.

Cause (verified by experiment against the packaged app):
- apps/desktop/electron/mcp/bundled-mcp-servers.ts launches the server with the app's main executable (execPath from apps/desktop/electron/main.ts:1138) and ELECTRON_RUN_AS_NODE=1.
- chrome-devtools-mcp sets process.title. On macOS that registers the process with Launch Services. The main executable's Info.plist has no LSUIElement, so the process is registered as a Foreground app and gets a Dock icon.
- Probe results (lsappinfo ApplicationType): main executable + idle script = not registered; main executable + script that only sets process.title = Foreground; main executable + the real server = Foreground; 'pi-gui Helper' executable + the real server = UIElement (no Dock icon); helper + process.title = UIElement.

Fix direction: on macOS run Node-mode children with process.helperExecPath (pi-gui Helper.app, LSUIElement=true) instead of process.execPath. packages/pi-sdk-driver/src/mcp-cli.ts spawns the pi CLI the same way and should get the same treatment. Check the helper still runs the server with no Node on PATH (tests/production/packaged-mcp-status.spec.ts covers that today for the main executable).

Related, decide in design whether it is in scope: each thread starts its own chrome-devtools-mcp process at start and keeps it for the thread's life even though the server's exposure is 'deferred', so 26 idle threads means 26 idle server processes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On macOS a running bundled chrome-devtools server is not registered as a Foreground app (lsappinfo reports UIElement or nothing), checked against the packaged app
- [ ] #2 The pi mcp CLI child started by the app does not appear in the Dock either
- [ ] #3 The packaged app still runs the chrome-devtools server with no Node on PATH
- [ ] #4 Linux and Windows launches are unchanged
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Done: fixed by OpenSpec change shared-mcp-servers (TASK-214, PR #50), which runs local MCP servers once per scope without Dock icons.
<!-- SECTION:NOTES:END -->
