---
id: TASK-147
title: Run the pi runtime and its extensions outside Electron's main process
status: To Do
assignee: []
created_date: '2026-12-06T20:35:01Z'
updated_date: '2026-12-07T10:49:35Z'
labels:
  - desktop
  - driver
  - performance
dependencies: []
references:
  - apps/desktop/electron/application/app-store.ts
  - packages/pi-sdk-driver/src/pi-sdk-driver.ts
  - packages/pi-sdk-driver/src/mcp-cli.ts
priority: high
type: feature
ordinal: 500
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: pi-gui creates the pi SDK driver inside Electron's main process (apps/desktop/electron/application/app-store.ts:329, new PiSdkDriver). Every pi session, and every pi extension it loads (the built-in lifecycle, user-installed packages, MCP clients), runs on the main process's event loop. Any synchronous or CPU-heavy work in an extension freezes window input, IPC and rendering for all threads at once. Examples: better-sqlite3 queries and session indexing in pi-hermes-memory, local embedding models in memory extensions, large JSONL parsing. pi-gui cannot vet what users install, so the app must stay responsive whatever an extension does. Native modules loaded by extensions also have to match Electron's ABI today, which a separate Node-mode process could avoid or simplify.

Direction (to be decided in an OpenSpec change): host PiSdkDriver in an Electron utilityProcess (or a Node child process run with ELECTRON_RUN_AS_NODE, as mcp-cli.ts already does for the pi CLI) and talk to it over a typed message channel. Main keeps the windows, IPC to the renderer, menus, notifications, and other OS integration. Keep pi-sdk-driver a thin layer over pi-mono; the change is where it runs, not what it does.

Open questions: which driver calls are synchronous today and need an async boundary; how extension UI (extension views, ask_user, notices) and built-in extensions that call into main cross the boundary; crash and restart of the runtime process without losing sessions or drafts; startup latency.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The pi SDK driver, all pi sessions and all loaded pi extensions run in a process other than Electron's main process
- [ ] #2 A test extension that blocks its event loop for 5 seconds during a turn does not block window input, thread switching or streaming in other threads
- [ ] #3 Existing desktop flows still work on the real Electron surface: send, stream, stop, thread switching, tools, extension views, ask_user, drafts and restart
- [ ] #4 If the runtime process crashes, the user sees it and the app recovers without losing session history or drafts
- [ ] #5 Per-session isolation and event ordering are preserved across the process boundary
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-06: raised while evaluating a bundled memory extension (TASK-202, research in doc-1). Measured example of the problem: pi-hermes-memory under pi-gui's Electron runtime blocks the main thread ~1.3s on its first load (TypeScript compile), 120-430ms per new thread with default settings (synchronous SQLite integrity check), and 0.3-2s per startup while indexing past sessions. The user asked for this task to be the highest priority.

2026-12-07: companion task TASK-204 covers the renderer side (renderer-owned UI state, pending states, async actions, no sync IPC). This task stays the process move only.
<!-- SECTION:NOTES:END -->
