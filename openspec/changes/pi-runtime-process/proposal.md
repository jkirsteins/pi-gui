# Proposal

## Why

pi-gui runs the pi SDK driver, every pi session and every pi extension inside Electron's main process. Main is also Chromium's browser process and dispatches window input, so any synchronous work in an extension freezes the whole app. Measured with pi-hermes-memory: main blocked about 1.3 s on first load, 120-430 ms per new thread and 0.3-2 s per startup. pi-gui cannot vet what users install, so the window must stay responsive whatever an extension does (backlog TASK-147).

"Blocked" means two things here. A **freeze**, where the window stops reacting to input, is never acceptable. A **wait**, where one thread's work is delayed, is acceptable only while the UI shows that pi is starting or busy.

## What Changes

- pi runs in **runtime processes** that Electron main starts as utility processes. Main keeps windows, renderer IPC, menus, notifications, OS integration and the stores it already owns.
- **One runtime process per thread family.** A family is a root thread and every thread it started, transitively, through pi-gui's orchestration links. A standalone thread, including a fork, is its own family. A thread never changes family.
- A family's process **starts on demand** when one of its threads is opened or given work, and **exits** once none of its threads is in use, after a grace period.
- One extra **workspace runtime** process hosts the workspace-level work that loads extensions but belongs to no thread: runtime snapshots for settings and model pickers, MCP server lists, skill and extension lists, and session-file scanning for workspace sync.
- A typed, versioned message protocol connects main and each runtime process. It covers requests and responses, an acknowledged per-session event stream, cancellation, heartbeats and calls from the runtime back to main. Those calls cover: the catalog, git turn capture, extension views, every orchestration call (tools, archive, stand-down), scheduled-task tools, MCP sign-in links, notification muting and shared MCP server addresses. Main pushes the settings it owns (switched-off built-ins, bundled MCP servers, extension flags) to each runtime.
- **Main becomes the only writer of `catalogs.json`.** Runtime processes read and write the catalog through main.
- The built-in extensions (orchestration, scheduled tasks, lifecycle, Claude bridge) are built inside the runtime process. They reach main through the protocol instead of calling main's store directly.
- Extension view backends (Chord facet hosts) run in the runtime process. Main keeps asset checks, frames, connections and host actions, and relays view messages.
- **Visible runtime status** in each thread of a family: "Starting pi...", "Restarting pi...", "pi is busy" with a Restart pi button, and "The pi runtime keeps crashing" with a Restart button.
- **Restart pi.** The user can end a busy family's process. Main recovers it as after a crash, without counting the restart toward the crash-loop guard. Other families are not affected.
- **Crash recovery.** When a family's process exits unexpectedly, main restarts it and reopens its sessions. Turns that were running end as interrupted, with an inline notice. They are never re-run. History, drafts and queued messages are kept. After three crashes in a row with no completed turn between them, main stops restarting automatically and offers Restart. Other families are not affected.
- **Shared MCP servers keep working across runtime processes.** This change depends on TASK-214 (OpenSpec change `shared-mcp-servers`), which is merged first and runs pi-gui's local MCP servers once per scope in an MCP hub. Sessions in runtime processes reach the hub the same way, and a family crash leaves the hub and its servers running.
- **BREAKING (internal):** `PiSdkDriver` is no longer constructed in main. Test code that patches `PiSdkDriver.prototype` in main patches the main-side runtime client instead.

## Non-goals

- **Native-module ABI.** Moving pi out of main does not change the ABI that extensions' native modules must match. The process host is still Electron: as Node it reports `process.versions.modules` 136, while system Node 26.4 reports 147. Neither a utility process nor an `ELECTRON_RUN_AS_NODE` child removes the mismatch. TASK-147's description suggested otherwise, and that claim is wrong.
- A cap on turns running at once ("Waiting for a free slot") belongs to TASK-187. This design keeps one place where such a cap can be added later.
- Renderer-owned UI state, pending states for every action and removing sync IPC belong to TASK-204. This change adds only the runtime status indicators above.
- Remote runtimes over SSH (TASK-28) and pausing a family (TASK-187) are later work. The family boundary is chosen so they can reuse it.
- Making any extension faster. A blocked family still waits. It just no longer freezes the app.
- Sharing MCP servers between threads, their scopes, idle stop and keeping them out of the Dock belong to TASK-214. One shared Chrome with a context per thread is spike TASK-215. This change only carries TASK-214's registration across the process boundary.

## Capabilities

### New Capabilities

- `runtime-processes`: where pi sessions and extensions run, how threads map to runtime processes, process lifetime, the main-runtime boundary (ordering, isolation, catalog ownership), and that existing desktop flows keep working across it.
- `runtime-status`: the runtime states each thread shows ("Starting pi...", "pi is busy", "Restarting pi...") and that the window keeps reacting while a family waits.
- `runtime-recovery`: what happens when a runtime process crashes. This covers restart, interrupted turns, kept history and drafts, the user's Restart pi for a busy family, the crash-loop guard with its Restart button, and isolation from other families, shared MCP servers included.

### Modified Capabilities

None. Existing specs describe behaviour that stays the same. Their checks keep passing through the new boundary, and the `runtime-processes` capability proves that.

## Impact

- `packages/pi-sdk-driver`: new process protocol, runtime host and main-side runtime client. `PiSdkDriver` stays the in-process driver that the host wraps. Extension view activation moves next to the driver. `listMcpServers` and the other sync calls become async at the boundary.
- `packages/catalogs`: a guard that refuses catalog writes inside a runtime process.
- `apps/desktop/electron`: a new `runtime/` area with the utility-process entry, the family router, process lifetime with log forwarding, the heartbeat, and crash recovery. Three test hooks: `runtimeProcesses()`, `signInUrlsOpened()` and `notificationsMuted()`. `app-store.ts` talks to the router instead of `PiSdkDriver`. `main.ts` builds the runtime configuration instead of built-in factories. The orchestration and scheduled-task bridges become protocol handlers. The extension view owner relays to runtime backends.
- `apps/desktop/electron.vite.config.mjs`: a second main-bundle entry for the runtime process.
- Renderer: a runtime status line in the thread view, with copy in every message catalog.
- MCP: the `sharedMcpServer` driver option that TASK-214 adds becomes a runtime-to-main call, and the MCP hub's address and access token go into the runtime configuration.
- Tests: new node tests for the protocol, new desktop unit tests for routing, recovery, the runtime entry and the built-in bridges, a new core Electron spec with a test extension that blocks its event loop until the test releases it, and a packaged-app spec. Five existing core specs are updated: four patch the driver in main, and one asserts the lease holder's pid.
- Docs: `docs/architecture.md` (execution path, owners, persistent data, extension view boundary).
- Memory: each running family costs about 160 MB RSS before its sessions (measured), plus one workspace runtime.
