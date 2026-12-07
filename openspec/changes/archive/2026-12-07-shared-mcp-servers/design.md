# Design

## Context

See proposal.md for why. The facts below come from the code at `3a52809c` and shape the approach.

- `bundledMcpServers()` in `apps/desktop/electron/mcp/bundled-mcp-servers.ts` lists four servers. Three are remote (`url`). `chrome-devtools` is local: `command: process.execPath` (the app's main executable), the shipped `chrome-devtools-mcp.js` as first argument, and `ELECTRON_RUN_AS_NODE=1`. Under `PI_APP_TEST_MODE` the list comes from `PI_APP_TEST_BUNDLED_MCP_SERVERS`.
- `DesktopAppStore` hands the driver `bundledMcpServers: () => enabled servers` (`app-store.ts` ~352). The driver's `bundledMcpExtension` (`packages/pi-sdk-driver/src/bundled-mcp-extension.ts`) calls `pi.registerMcpServer` for each one in its factory, so every session registers every switched-on bundled server. `RuntimeSupervisor` also loads that extension for its Settings inventory, which has no `session_start`.
- The lifecycle built-in registers `backlog` in `session_start` (`plugins/lifecycle/extensions/lifecycle.ts`, `registerBacklog`): the binary found with `bash -lc "command -v backlog"`, `args: ["mcp", "start"]`, `env: { BACKLOG_CWD: <primary checkout> }`, `exposure: "deferred"`, five tools `direct`. `backlog_init` registers it again with `restart`.
- pi's MCP extension connects every registered server when the session starts, and servers registered later right away (pi `dist/extensions/mcp/index.js`). `pi.registerMcpServer` accepts a second registration of the same name from the same extension, and refuses one from another extension.
- pi's event bus (`createEventBus`) is a Node `EventEmitter`. `emit` runs each listener synchronously up to its first `await`. The desktop view bridge already uses an `accept` callback in an event payload (`desktop-extension-bridge.ts`).
- Settings' MCP status for bundled servers (`readBundledMcpStatus` in `packages/pi-sdk-driver/src/bundled-mcp.ts`) opens a real connection to each server with pi's own `McpServerConnection`. For `chrome-devtools` that starts a full `chrome-devtools-mcp` and Chrome on every status read. A server whose config carries an `Authorization` header is reported with `usesOAuth: false`.
- Switching a bundled server off (`setBundledMcpServerEnabled`) saves the switch and reloads every open session, so it re-registers without that server.
- Test hooks live on `globalThis.__PI_APP_TEST_HOOKS` in main, only under `PI_APP_TEST_MODE`.
- Main is bundled by electron-vite with dependencies externalized. `@earendil-works/pi-mcp` 1.8.0 (pi's standalone MCP client, with `McpClient` and `StdioTransport`) is installed as a dependency of pi but is not a direct dependency of `apps/desktop`.
- pi's MCP client speaks protocol `2025-11-25` to HTTP servers: `initialize` with a session id, then a `GET` event stream for server notifications. `McpServerConnection.withClient` retries a request once on a new session when the server answers 404 for a known session id ("restart, deploy").
- What a real server answers at `initialize` (measured):

| Server                | Capabilities                                                 | Instructions                                                                              | Tools | `tools/list` size |
| --------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | ----- | ----------------- |
| `chrome-devtools-mcp` | `tools` (listChanged), `logging`                             | none                                                                                      | 33    | 33 KB             |
| `backlog mcp start`   | `tools`, `resources`, `prompts` (all listChanged), `logging` | 209 chars ("At the beginning of each session, list the available resources and read ...") | 24    | 21 KB             |

pi uses `instructions` in server summaries and `resources` through its resource tools, which run only when the model calls them. It does not use prompts.

## Goals / Non-Goals

**Goals:**

- At most one copy of each local pi-gui MCP server per scope key, and none for a thread that never uses it.
- No MCP server process in the Dock.
- A crash of one server or of the hub stays visible and small.
- pi and the lifecycle plugin stay unaware of pi-gui internals. `pi-sdk-driver` stays a thin bridge.
- No wall-clock thresholds in tests.

**Non-Goals:**

- See proposal.md, Non-goals.
- Changing pi or `pi-mcp`.

## Decisions

### 1. Host: one hub in an Electron utility process

Main starts the hub with `utilityProcess.fork` from a second main-bundle entry (`out/main/mcp-hub.js`), early in `app.whenReady`, before the store opens sessions. The hub belongs to no thread or family.

- In-main hosting was rejected: screenshots and page snapshots of several MB would be parsed on main's event loop, which also dispatches window input.
- A plain `child_process` with `ELECTRON_RUN_AS_NODE` was rejected: it runs with the app's main executable, which is exactly what puts processes in the Dock.
- Inside a utility process `process.execPath` is `Electron Helper` (spiked), which decision 7 relies on.

Main and the hub talk over `parentPort` messages:

| Direction   | Message                                                     | Meaning                                                                                                            |
| ----------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| main -> hub | `start { token, port, appExecPath, savedAnswersPath }`      | Listen on `port` (0 on first start) and use these values.                                                          |
| hub -> main | `ready { port }`                                            | Listening. Main keeps the port for restarts.                                                                       |
| main -> hub | `define { route, name, scopeKey, command, args, env, cwd }` | A route the hub may serve. Re-sent after a restart.                                                                |
| main -> hub | `stop { name }`                                             | Stop every copy, starting copy and answers reader of that server, forget its routes, refuse starts (switched off). |
| main -> hub | `expireIdle {}`                                             | Test hook: stop every copy with no request in flight.                                                              |
| hub -> main | `copies { copies: [{ name, scopeKey, pid }] }`              | Sent on every start and stop of a copy. Main mirrors it.                                                           |

The hub runs only definitions main sent. Its logic lives in `apps/desktop/electron/mcp/hub/mcp-hub.ts` as `createMcpHub(options)`, with an injected clock, so unit tests run it in the test process. `mcp-hub-entry.ts` is the thin `parentPort` wrapper.

### 2. Routes and addresses

- The hub listens on `127.0.0.1` only.
- Each (server name, scope key) pair gets a route: an opaque random id that main creates on first use and keeps for the app's run. Sessions use `http://127.0.0.1:<port>/mcp/<route>`.
- Settings uses a status route per server, `http://127.0.0.1:<port>/status/<name>`. It answers `initialize` and `tools/list` only, and never forwards a use.
- An unknown route or session id gets 404.

### 3. Scopes and scope keys

| Scope     | Key                                                                                                                                                                                                                                                                                                 | Server                  | Copy's working folder |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | --------------------- |
| `app`     | `app`                                                                                                                                                                                                                                                                                               | test servers            | the user's home       |
| `project` | the project folder: for bundled servers the primary checkout that git reports for the session's folder (`git rev-parse --git-common-dir`), the folder itself outside git, which holds before the app has registered a new worktree; for the backlog offer, the primary checkout the lifecycle sends | `backlog`, test servers | the project folder    |
| `thread`  | the session id                                                                                                                                                                                                                                                                                      | `chrome-devtools`       | the session's folder  |

- Scope is part of a bundled definition. `chrome-devtools` is `thread`. A local test definition in `PI_APP_TEST_BUNDLED_MCP_SERVERS` may set `scope`; without one it is `thread`, the scope that never shares state. The parser removes `scope` before the config reaches pi.
- Only local (`command`) definitions go through the hub. Remote (`url`) definitions keep today's path.
- Both project rules give the primary checkout for a pi-gui worktree. They never key the same server, so they cannot disagree.
- A pure function `scopeKey(scope, { sessionId, projectDir })` computes keys. It is the unit under "Scope keys".

### 4. Registration from sessions

Today's driver runs in main, so asking main for an address is a plain function call, not a message. The seam is one new driver option, `sharedMcpServer`:

```ts
type SharedMcpServerRequest =
  | { name: string; session: { workspaceId: string; sessionId: string; cwd: string } } // a bundled local server
  | { name: string; offer: SharedMcpServerOffer }; // an offer from pi's event bus (decision 5)
// undefined: main declines. Otherwise the address, once the hub is ready.
type SharedMcpServer = (
  request: SharedMcpServerRequest,
) => Promise<{ url: string; headers: Record<string, string> }> | undefined;
```

- Main computes the scope key, not the driver: only main resolves a session's project. The address is `{ url: <route>, headers: { Authorization: "Bearer <token>" } }`.
- `bundledMcpServers` keeps its shape, `() => enabled servers`. A local entry now carries its `scope`.
- `bundledMcpExtension` keeps registering entries with a `url` in its factory, as today (the remote servers; also all the Settings inventory sees). For each entry with a `scope` it calls `sharedMcpServer({ name, session })` in `session_start` and registers `{ url, headers, exposure, description }`. A reload or a new session runs `session_start` again and registers the new address.
- When TASK-147 moves pi into runtime processes, `sharedMcpServer` becomes a runtime-to-main call, and the token and port go into the runtime configuration. Nothing else in this design changes.

### 5. The backlog offer

The lifecycle must work in plain pi and must not import pi-gui. It offers its server on pi's event bus and registers the local command only when nobody takes the offer.

```ts
// lifecycle, in registerBacklog
let address: Promise<{ url: string; headers: Record<string, string> }> | undefined;
pi.events.emit("pi-gui:shared-mcp-server", {
  name: "backlog",
  scope: "project",
  project: p.checkout.primary,
  config: localConfig, // command, args, env, description, exposure, toolExposure
  accept: (given) => {
    address = given;
  },
});
```

- If `accept` was called by the time `emit` returns, the lifecycle awaits the address and registers `{ ...localConfig without command, args, env, url, headers }`. If the address fails, it registers `localConfig` and logs a warning.
- Otherwise it registers `localConfig`, as today.
- The lifecycle registers the hub address itself, instead of pi-gui registering `backlog` for it (as the earlier draft had it). pi refuses a registration of a name that another extension owns, so with pi-gui as owner the lifecycle's re-registration after `backlog_init` would throw, and its `unregisterMcpServer("backlog")` would do nothing.
- pi-gui's `bundledMcpExtension` listens on the bus in its factory, so it is listening before any `session_start`. It calls `sharedMcpServer({ name, offer })`, which decides synchronously. Main takes only `name: "backlog"`, `scope: "project"`, an absolute project folder, `args: ["mcp", "start"]` and no environment but `BACKLOG_CWD` set to that folder, and declines everything else. It never runs the command the offer names: it finds the `backlog` executable itself, as the lifecycle does (a login shell's `command -v backlog`, else the bare name), and runs that, so the hub never runs a file an arbitrary extension chose. When main takes it, the listener calls `accept` with main's promise before returning.
- Main defines the route with the offered command, arguments and environment, and the offered project as scope key.
- `backlog_init`'s re-registration goes through the same offer. The project had no backlog before, so no copy of it ran.

### 6. First use, saved answers, idle stop

- **Saved answers.** For each server the hub saves its `initialize` result (capabilities, instructions, server info) and its full tool list in `<userData>/mcp-hub/servers.json`. They are keyed by server name and a fingerprint of command, arguments, and the modification times of the command and of the first argument when those are files. An app update or a new `backlog` binary therefore reads fresh answers.
- **Connection.** `initialize`, `notifications/initialized`, `ping` and `tools/list` are answered from the saved answers. The hub sets `tools.listChanged` in the capabilities it answers. A `GET` opens the session's event stream.
- **Use.** Every other request (a tool call, `resources/list`, `resources/templates/list`, `resources/read`) is a use. The hub starts the copy for that route if none runs and forwards the request over one `pi-mcp` `McpClient` with a `StdioTransport` per copy. Concurrent first uses of one route wait for the same start. When the session drops its HTTP request (Stop in the thread), the hub cancels the forwarded request.
- **No saved answers.** The first connection that needs them starts a copy that belongs to no route, reads `initialize` and `tools/list`, saves them, answers every waiting connection and stops. The earlier draft let that copy idle out instead; but it serves no scope key (Settings and other threads also connect without one), so keeping it would only hold memory. If it fails, the connection gets an error with the server's message, and Settings shows the server failed, as today.
- **Changed tools.** When a copy started for a use reports a tool list that differs from the saved one, or sends `notifications/tools/list_changed`, the hub saves the new list and sends `notifications/tools/list_changed` on the event stream of every session connected to that server. pi then lists the tools again.
- **Idle stop.** A copy stops when it has had no request in flight for 10 minutes (`MCP_SERVER_IDLE_MS`, a constant). The hub checks with `sweepIdle()` on a 30-second timer, using its injected clock. A copy with a request in flight is never idle. Closing the copy's stdin is the stop signal; `StdioTransport` sends SIGTERM and then SIGKILL if it does not exit.

### 7. Not in the Dock

When a definition's command equals the app's main executable (`appExecPath`, sent by main), the hub starts it with its own `process.execPath` (the Electron Helper on macOS) and the same arguments and environment. Other commands, such as `backlog`, run as they are; they are not applications. On Windows and Linux the substitution changes nothing that matters: there is no Dock.

### 8. Crashes

- **A server exits.** Every request waiting on that copy fails with a JSON-RPC error `MCP server "<name>" exited before it answered`. pi shows it as a failed tool row with that text (spiked). The copy is dropped, and the next use starts a new one. Other copies are untouched.
- **The hub exits.** Its server copies see their stdin close and exit (spiked for `chrome-devtools-mcp` with Chrome, and for `backlog`). Main sees the utility process exit, waits one second so a hub that cannot start does not spin, starts a new hub with a new access token, and sends every route again. The token changes at every start, because whatever listens on the old port next may have seen it. The new hub asks for the old port; if it is taken, it does not move by itself: it says so and exits, and main starts it on a new port. The moment main sees the hub exit it tells every open session (the driver option `onSharedMcpServersLost`), and each session unregisters its shared servers at once, so nothing more is sent to the old address, then asks main for new addresses, which wait for the next hub. The lifecycle does the same for `backlog` through the bus event `pi-gui:shared-mcp-servers-lost`. Main logs a port change. This covers every call made once main has seen the exit; a call made between the crash and main seeing it is the accepted window in Risks. Until a hub listens, a session's address request waits for the next hub and fails after 15 seconds, so the lifecycle falls back to its local command. A session's next request carries an old session id, gets 404, and pi opens a new session and retries once (spiked). Requests that were in flight fail.
- **Quit.** Main kills the hub on quit. Its copies exit the same way.

### 9. Access

- A random 32-byte token, base64url, made by main for every hub it starts. It reaches the hub in the `start` message, not in the environment or arguments, so it does not show in `ps`.
- Every request without `Authorization: Bearer <token>` gets 401 before any routing, and starts nothing.
- The hub sends no CORS headers, so a web page cannot read its answers.
- Sessions send the header, so pi's `usesOAuth` check is false and pi starts no sign-in for hub servers.

### 10. Settings, switches, sign-in

- `readBundledMcpStatus` gets, for a local bundled server, a config pointing at its status route with the token header. A saved list answers it without starting the server. The row's target text (`bundledMcpServerTarget`) is unchanged.
- `setBundledMcpServerEnabled(false)` also sends `stop { name }`, then reloads open sessions as today.
- Sign-in, sign-out, cards, the badge and `mcp.json` precedence concern remote and `mcp.json` servers, which keep today's path. pi still gives an `mcp.json` server of the same name precedence over a hub registration.

### 11. Test hooks and fixture

- `mcpServers()` returns main's mirror of running copies, `{ name, scopeKey, pid }[]`. List-reading copies have scope key `answers`.
- `expireIdleMcpServers()` sends `expireIdle` and resolves when the hub has reported the stops.
- `mcpHub()` returns `{ pid, port }` of the current hub process.
- All three exist only under `PI_APP_TEST_MODE`.
- `apps/desktop/tests/helpers/pid-mcp-server.mjs` is a stdio MCP server with `whoami` (returns its pid), `crash` (exits before answering), instructions and one resource. `PID_MCP_EXTRA_TOOL=1` adds a tool.
- Core tests run the fixture through `PI_APP_TEST_BUNDLED_MCP_SERVERS` with `scope` `app` or `project`, and the real `chrome-devtools` for the browser scenarios. A `test:core:shared-mcp` script runs `apps/desktop/tests/core/shared-mcp-servers.spec.ts` through `scripts/run-core-spec.mjs`, like `test:core:bundled-mcp`, so `-g` names pass through unchanged.

### 12. Browser isolation

`chrome-devtools-mcp` cannot isolate clients inside one process (spiked, see below), so the browser server is `thread` scoped: one copy with its own throwaway profile (`--isolated`) per thread that used it in the last 10 minutes. A shared browser with a context per thread behind a CDP proxy is TASK-215.

## Spikes

Run in `/tmp/pi-runtime-spike` and `/tmp/shared-mcp-spike`, outside the worktree, against the primary checkout at the same commit: Electron 37.10.3, pi 1.8.0, `@earendil-works/pi-mcp` 1.8.0, `chrome-devtools-mcp` 1.15.0, macOS.

| Question                                                        | Result                                                                                                                                                                                                                                       |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Why do browser servers show in the Dock? (re-run today)         | Launched with the main executable and `ELECTRON_RUN_AS_NODE=1`, `lsappinfo` reports the server as `Foreground`.                                                                                                                              |
| Does the Helper executable avoid it? (re-run today)             | The same server launched with `Electron Helper` is `UIElement`, with no Dock icon, and still lists 33 tools. The headless Chrome it starts is `BackgroundOnly`.                                                                              |
| Is a utility process's `execPath` the Helper? (re-run today)    | Yes: `.../Electron Helper.app/Contents/MacOS/Electron Helper`, and it runs as Node 22.21.1 with `ELECTRON_RUN_AS_NODE=1`.                                                                                                                    |
| Can a session's connection be answered without the real server? | Yes. Real `PiSdkDriver` sessions registered by `url` got `initialize`, `notifications/initialized`, the `GET` stream and `tools/list` from saved answers. No server started (re-run today with the new hub: 0 copies before the first call). |
| Does a real tool call work through the hub, with no OAuth?      | Yes. In a real pi turn with a scripted model, the model called the tool, the hub started the server on that call, and the result reached the model. The registration carried an `Authorization` header, so pi started no sign-in.            |
| Can a server be registered per session?                         | Yes, from `session_start`, with the session id in the URL.                                                                                                                                                                                   |
| Can one `chrome-devtools-mcp` serve several clients apart?      | No. It speaks stdio only, has one selected page per process, and `list_pages` lists every page of its browser. Two routes with two copies kept pages apart.                                                                                  |
| Does a list change on the `GET` stream reach pi? (new)          | Yes. Saved list `whoami, crash`; the started copy reported `extra` too. The hub sent `notifications/tools/list_changed` on the stream, pi listed the tools again, and the model's next request offered `mcp__pid__extra`.                    |
| What does pi show when a server exits mid-call? (new)           | The tool result the model received was exactly the hub's error text, `MCP server "pid" exited before it answered`. The next call started a new copy (new pid).                                                                               |
| Does a session survive a hub restart at the same port? (new)    | Yes. After the hub was killed and a new one started on the same port, pi's next call got 404 for its old session id, sent a new `initialize`, and the call succeeded on a new copy. No session was reopened.                                 |
| Is a request without the token refused? (new)                   | Yes, 401.                                                                                                                                                                                                                                    |
| Does `pi-mcp` work as the hub's upstream client? (new)          | Yes. `McpClient` with `StdioTransport` started, listed and called the fixture server, `chrome-devtools-mcp` and `backlog mcp start`, and `onClose` fired when a copy exited.                                                                 |
| Do copies exit when their parent is killed? (new)               | Yes. After SIGKILL of the parent, `chrome-devtools-mcp` with its Chrome (8 processes) and `backlog mcp start` (2 processes) were all gone within 4 s: they exit when their stdin closes.                                                     |
| What does one browser copy cost?                                | 8 processes (node, Chrome and helpers), about 1,040 MB summed RSS with one page open. Summed RSS counts shared memory more than once.                                                                                                        |

## Acceptance criteria map (TASK-214)

| Criterion                                                                           | Scenarios                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. One process per app-wide server; per-project once per project, worktrees in      | "An app-wide server runs once for threads in several families", "A per-project server runs once per project", "Scope keys", "The lifecycle offers its backlog server to pi-gui", "The driver passes offers between pi's event bus and main", "Main accepts only the backlog offer", "Instructions and resources reach sessions through the hub"                                     |
| 2. No copy without a call; Settings still shows connected with tool count           | "A thread that never uses a shared server starts none", "A server without saved answers is started once to read them", "A changed tool list reaches connected sessions"                                                                                                                                                                                                             |
| 3. Idle stop and start on the next call                                             | "An idle server stops and starts again on the next call", "The idle time counts from the last use"                                                                                                                                                                                                                                                                                  |
| 4. Browser threads do not see each other's pages, also lead and worker              | "Two threads do not see each other's pages", "Scope keys"                                                                                                                                                                                                                                                                                                                           |
| 5. Not Foreground, no Dock icon                                                     | "No shared MCP server is a foreground app on macOS", "Servers defined with the app's executable use the hub's executable"                                                                                                                                                                                                                                                           |
| 6. Server crash fails only its calls, names it, restarts; hub restarts same address | "A server crash fails only its own call, visibly", "A server crash leaves other servers running", "The hub restarts at the same address"                                                                                                                                                                                                                                            |
| 7. Hub refuses requests without the token                                           | "A request without the token is refused"                                                                                                                                                                                                                                                                                                                                            |
| 8. Switch off stops copies; sign-in, cards, mcp.json overrides keep working         | "Switching a shared server off stops its copies", "The switch still hides a bundled server", "Signing in to a bundled server still works", "The MCP card still appears and signs in", "A user's mcp.json server still replaces a bundled one", "The bundled browser server works through the hub and shows in Settings", "The packaged app runs the browser server through its hub" |
| 9. Plain pi: backlog starts locally as today                                        | "Without pi-gui the backlog server starts locally as before", "A failed hub address falls back to the local backlog server"                                                                                                                                                                                                                                                         |

## Risks / Trade-offs

- [A call made between the hub's crash and main noticing it can still reach a program that took the old port] -> The token in that call stops working once the new hub starts, because every hub has its own. Accepted for this change; closing the window is backlog task TASK-229.
- [A saved list can say "connected" for a server that can no longer start, for example after Chrome was removed] -> The first call fails with an error naming the server and the server's own message, and the thread shows it. The fingerprint renews the answers after an app update or a new `backlog` binary.
- [Copies do not get each session's MCP roots, since one copy serves several sessions] -> `backlog` uses `BACKLOG_CWD`, and `chrome-devtools-mcp` does not use roots. A thread-scoped copy starts in the session's folder.
- [Calls in flight when the hub dies fail] -> They fail with a connection error in the tool row. The next call works.
- [The port is taken by another program between a hub crash and its restart] -> Unlikely on loopback within a second. The hub moves to a new port (decision 8). Until an open thread reloads, its calls to shared servers fail with a connection error.
- [The first-ever use of a server pays one extra start: one copy reads the answers and stops, then the call starts another] -> Once per server and fingerprint.
- [A lead with several workers that all use the browser runs one browser each] -> That is the isolation rule. TASK-215 can reduce it.
- [A server that ignores stdin close would survive a hub crash] -> Both shipped servers exit (spiked). `StdioTransport` escalates to SIGTERM and SIGKILL on a normal stop.

## Migration Plan

- No data migration. `mcp-hub/servers.json` is new and can be deleted at any time; the hub then reads the answers again.
- No flag: a flag would keep two registration paths alive. Rollback is reverting the merge.
- Order of work is in tasks.md: hub with unit tests first, then main and the driver, then the lifecycle offer, then the core and packaged checks.

## Open Questions

- None for the user. The idle time (10 minutes) and the hub restart delay (1 second) are constants that can be tuned later without changing the specs.
