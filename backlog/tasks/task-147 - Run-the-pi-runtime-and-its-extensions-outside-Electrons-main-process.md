---
id: TASK-147
title: Run the pi runtime and its extensions outside Electron's main process
status: Done
assignee: []
created_date: '2026-12-06T20:35:01Z'
updated_date: '2026-12-09T09:18:34Z'
labels:
  - desktop
  - driver
  - performance
dependencies:
  - TASK-214
  - TASK-232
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

2026-12-07 decisions with the user (OpenSpec change `pi-runtime-process`):
- Process model: one pi runtime process per thread family (a root thread and every thread it started, transitively; a standalone thread is its own family). Lead and its workers share a process. A family process starts on demand and exits when none of its threads is open; starting is visible ('Starting pi...').
- Rejected: one shared process (no isolation between tasks), per-thread (memory), a fixed pool or CPU-based spawning (pi's own processes are not where load comes from; tool child processes are).
- The concurrency cap / 'Waiting for a free slot' goes to TASK-187, not here.
- 'Blocked' means two things: freeze (never acceptable) and wait (acceptable with a visible activity indicator). Checks use no timing limits: a test extension blocks until the test releases it.
- Crash default (user may still change at design approval): restart the family's process automatically, mark interrupted turns as interrupted without re-running them, keep history and drafts, stop restarting after repeated crashes and show a Restart button.
- Main becomes the only writer of catalogs.json (today written by main and driver without a lock). pi's auth.json and settings.json already use file locks (checked).
- Out of scope: native-module ABI. Checked: Electron-as-Node uses ABI 136, system Node 26.4 uses 147, so neither utilityProcess nor ELECTRON_RUN_AS_NODE removes the mismatch.

2026-12-07: scope added by the user: shared MCP servers. Found 27 chrome-devtools-mcp (~2.3 GB) and 26 backlog MCP (~1 GB+) children of pi-gui main, because pi connects every enabled MCP server per session at session start. Each chrome-devtools-mcp is a Foreground app, so each shows as an 'exec' Dock icon. Decided: pi-gui's bundled MCP servers run once per scope (app-wide for stateless servers, per project for backlog, browser server keeps per-thread isolation), start on first use, stop when idle, never show in the Dock, and do not depend on family runtime processes. The user's own mcp.json servers keep pi's behaviour (lead default, open at approval).

2026-12-07: the user decided to split shared MCP servers out into TASK-214 (change `shared-mcp-servers`), which lands first. Browser isolation: one chrome-devtools-mcp copy per thread that uses the browser; shared-Chrome option is spike TASK-215. TASK-147 keeps one cross-over scenario (a family runtime crash leaves shared MCP servers working), so it depends on TASK-214.

2026-12-07: build done except two checks, PR #49 (draft). (1) The shared-MCP crash scenario waits for TASK-214 (PR #50). (2) The full core suite scenario waits for TASK-232: 8 core tests fail on jk without this change. When both are merged into jk, the implementer merges jk in, finishes the hub seam and the scenario, and runs the full suite once.

2026-12-08: after 2 review fix rounds, 5 blocking findings remained, nearly all races around a family process ending. The user chose to simplify the lifecycle instead of patching: no idle stop (a family process lives until its task is archived or done, or quit); no automatic replay after a crash (lazy restart, queued messages go back to the composer, interrupted note once); children killed by their parent on clean stop, main kills process groups only after crash or Restart pi (non-detached children and rare pid reuse are known limits); the window never waits for pi (folds in TASK-254). Back to design for re-approval.

2026-12-09: review done. Round 3 (simplified lifecycle) confirmed all 9 items closed. One new bug from fix G moved to TASK-257 and a badge note to TASK-258 by the user, who chose to merge now. PR #49 is being archived and marked ready.

2026-12-09: PR #49 merged into jk as merge commit 9f78a651. Follow-ups: TASK-257 (slash command during startup holds the window's action queue), TASK-258, TASK-259, TASK-256, TASK-247, TASK-242, TASK-243.
<!-- SECTION:NOTES:END -->
