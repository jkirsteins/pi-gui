# Proposal

## Why

pi connects every enabled MCP server when a session starts, whether or not the thread ever uses it (pi `docs/mcp.md`, "Diagnose connection problems"). Under pi-gui that means one copy of each local MCP server per open thread. Seen on 2026-12-07: 27 copies of the bundled `chrome-devtools-mcp` (about 2.3 GB) and 26 copies of the lifecycle's `backlog mcp start` (a node wrapper plus a native binary each, about 1-4 GB). Each `chrome-devtools-mcp` copy runs with the app's main executable, which macOS registers as a Foreground app, so each one adds an icon to the Dock (backlog TASK-214).

This change lands before TASK-147 (pi out of Electron main). It does not need pi to move: it works with today's in-main driver.

## What Changes

- pi-gui runs one **MCP hub** in its own Electron utility process, started and supervised by main. It belongs to no thread and no thread family.
- Sessions reach a shared server through pi's existing `pi.registerMcpServer` with a `127.0.0.1` URL and an access token in an `Authorization` header, so pi starts no sign-in for it. pi itself is not changed, and `pi-sdk-driver` stays a thin bridge.
- Every local server pi-gui provides has a **scope**, and at most one copy runs per scope key:
  - `app`: one copy for the whole app;
  - `project`: one copy per project, where a worktree counts as its project (the lifecycle's `backlog` server);
  - `thread`: one copy per thread (the bundled `chrome-devtools` server, because one `chrome-devtools-mcp` process cannot keep clients apart; a lead and its workers do not share pages).
- **Start on first use.** The hub answers a session's connection (`initialize`, `tools/list`) from a saved copy of the server's answers. It starts the server only when a thread uses it: a tool call, or a resource read. A thread that never uses a server starts nothing. A server with no saved answers is started once to read them and then stopped.
- **Stop when idle.** A copy stops after 10 minutes without use and starts again on the next use.
- **No Dock icons.** A server whose command is the app's main executable runs with the hub's own executable, the Electron Helper, which macOS treats as a background UI element.
- **Crashes stay small.** A server that exits fails only the calls waiting on it, with an error that names it, and the next call starts a new copy. Main restarts a crashed hub with a new token, on the same port when it is free. Once main has seen the hub exit, open sessions drop the old address and register the new one when it is ready, so they send nothing to the old port. A call made before main sees the exit is not covered (TASK-229).
- **The lifecycle's backlog server** is offered to pi-gui on pi's event bus. pi-gui accepts it as a `project` server. In plain pi nobody accepts, and the lifecycle registers the local `backlog mcp start` command as today, so the lifecycle stays generic and does not import pi-gui.
- Settings reads a hub server's status from the saved answers, so opening Settings starts no server. Switching a bundled server off also stops its running copies.

## Non-goals

- MCP servers from the user's own `mcp.json` keep pi's normal behaviour: every session connects its own copy.
- The remote bundled servers (Vercel, Cloudflare, OpenRouter) start no local process and stay as they are.
- One shared browser with a browser context per thread behind a CDP proxy. That is TASK-215. Here the browser server is one copy per thread that uses it.
- Moving pi out of Electron main (TASK-147). TASK-147 keeps the cross-over scenario "a family runtime crash leaves shared MCP servers and other families' calls working" and depends on this change.

## Capabilities

### New Capabilities

- `shared-mcp-servers`: pi-gui's local MCP servers run once per scope in an MCP hub. It covers scopes and scope keys, the lifecycle's backlog offer, start on first use, idle stop, saved server answers, per-thread browser isolation, staying out of the Dock, crash handling, hub access, and Settings, switches and sign-in with shared servers.

### Modified Capabilities

None. The `bundled-mcp-servers` requirements stay true as written: the `chrome-devtools` definition still names the server file shipped with the app, Settings still shows it connected with its tool count, and the switch still hides a server from threads. Their existing checks keep passing and are listed again in the new capability as proof that the hub path keeps them working.

## Impact

- `apps/desktop/electron/mcp/hub/`: the hub (HTTP server, copies per scope key, saved answers, idle stop, executable choice) and its utility-process entry.
- `apps/desktop/electron/mcp/shared-mcp-servers.ts`: main's side. It owns the token and port, starts and restarts the hub, keeps the route table, validates offers, gives sessions their registrations and Settings its status address, stops copies of a server that is switched off, and exposes two test hooks under `PI_APP_TEST_MODE`.
- `apps/desktop/electron/mcp/bundled-mcp-servers.ts`: definitions gain a scope (`chrome-devtools`: `thread`). Test definitions can name a scope.
- `apps/desktop/electron/application/app-store.ts` and `main.ts`: wire the shared servers into the driver callback, Settings status and the switch.
- `apps/desktop/electron.vite.config.mjs`: a second main-bundle input for the hub entry.
- `apps/desktop/package.json`: `@earendil-works/pi-mcp` (pi's own MCP client, already installed through pi) becomes a direct dependency, and a `test:core:shared-mcp` script. `scripts/assert-packaged-runtime-deps.mjs` lists it.
- `packages/pi-sdk-driver`: a new driver option, `sharedMcpServer`, asks main for a server's hub address. It is a plain callback while the driver runs in main; TASK-147 turns it into a runtime-to-main call. `bundledMcpExtension` registers hub servers in `session_start` with that address, and passes `pi-gui:shared-mcp-server` offers from pi's event bus to it.
- `plugins/lifecycle/extensions/lifecycle.ts`: `registerBacklog` offers the backlog server first and registers the local command only when nobody accepts.
- Tests: `apps/desktop/tests/unit/mcp-hub.spec.ts`, `apps/desktop/tests/unit/shared-mcp-servers.spec.ts`, `apps/desktop/tests/core/shared-mcp-servers.spec.ts`, the fixture `apps/desktop/tests/helpers/pid-mcp-server.mjs`, `packages/pi-sdk-driver/test/bundled-mcp-extension.test.mts` and `plugins/lifecycle/test/backlog-mcp.test.ts`.
- Docs: `docs/architecture.md` gets an owner row for the MCP hub.
- Processes: one hub process, plus one copy per scope key in use in the last 10 minutes, instead of one copy of each local server per open thread. A browser copy with its Chrome is about 1 GB of summed RSS per thread that used the browser in the last 10 minutes.
