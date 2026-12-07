---
id: doc-2
title: Draft OpenSpec change shared-mcp-servers (TASK-214)
type: specification
created_date: '2026-12-07T12:44:56Z'
tags:
  - mcp
  - openspec-draft
  - TASK-214
---
Draft of the OpenSpec change `shared-mcp-servers` for TASK-214. Written by the TASK-147 designer on 2026-12-07 and split out at the user's request. `openspec validate shared-mcp-servers --strict` passed on it in a scratch OpenSpec root. To use it: create `openspec/changes/shared-mcp-servers/` with the four files below (plus `.openspec.yaml` containing `schema: spec-driven`), then re-check everything against the current code. Spike scripts were in /tmp/pi-runtime-spike on the machine where it was written and may be gone.

Files: proposal.md, design.md, tasks.md, specs/shared-mcp-servers/spec.md (23 scenarios).

==================== FILE: proposal.md ====================

# Proposal

## Why

pi starts every enabled MCP server in every session ("Pi connects every enabled server in the background when a session starts", pi `docs/mcp.md`), whether or not the thread ever uses it. pi-gui's own local MCP servers therefore multiply with the number of threads.

- On the user's machine, pi-gui's main process had 26 `backlog mcp start` children: a node wrapper plus a native binary each, about 4 GB of summed RSS.
- Each copy of the bundled Chrome DevTools server runs with the app's main executable, so macOS lists it as a foreground app. The user saw a row of about 25 icons in the Dock.

Backlog task TASK-214.

## What Changes

- pi-gui's own local MCP servers run in one **MCP hub**, a utility process that main starts, instead of once per session. This covers the bundled Chrome DevTools server and the task lifecycle's backlog server, and test-mode bundled servers.
- Each server has a **scope**:
  - one copy for the app;
  - one per project, where a project's pi-gui worktrees count as the project;
  - one per thread.

  The backlog server is per project. The browser server is per thread, so threads never share pages, cookies or the selected page.

- Sessions reach a hub server by a local URL with an access token, through pi's existing `registerMcpServer`. pi itself is not changed.
- **First use, idle stop.**
  - The hub answers a session's connection from a saved tool list, and starts a server only when a thread calls one of its tools.
  - A server whose tool list is not saved yet is started once to read it.
  - A running copy stops after 10 minutes without a call and starts again on the next one.
- **Not in the Dock.** Servers that run with the app's executable run with the hub's own helper executable, which macOS does not show in the Dock.
- **Crashes.** A crashed server fails only its own waiting calls, with an error naming it, and starts again on the next call. Main restarts a crashed hub at the same address.
- **Access.** The hub listens on loopback only and refuses requests without its access token.
- Settings' switches, MCP status, MCP cards and sign-in keep working. Switching a server off stops its running copies.
- The lifecycle plugin offers its backlog server to pi-gui on pi's event bus. In plain pi nobody accepts the offer, and the lifecycle registers the local command as today.

## Non-goals

- MCP servers from the user's own `mcp.json` keep pi's normal behaviour: every session connects its own copy.
- The remote bundled servers (Vercel, Cloudflare, OpenRouter) start no local process and stay as they are.
- **One shared Chrome with a browser context per thread** (option B in design.md). chrome-devtools-mcp cannot isolate clients inside one process, so the user chose one browser server per thread that uses it (option A). Option B is backlog spike TASK-215.
- Moving pi out of Electron's main process. That is TASK-147 (OpenSpec change `pi-runtime-process`), which lands after this change and reuses the hub unchanged.

## Capabilities

### New Capabilities

- `shared-mcp-servers`: pi-gui's local MCP servers run once per scope in an MCP hub. Covers:
  - starting on first use and stopping when idle;
  - browser isolation per thread;
  - staying out of the Dock;
  - crash recovery of servers and the hub;
  - hub access;
  - Settings, status and sign-in.

### Modified Capabilities

None. The bundled server list keeps its definitions (the `bundled-mcp-servers` spec still holds), and only what a session registers changes.

## Impact

- `apps/desktop/electron/mcp/hub/`: the hub, started by main as a utility process (a new electron-vite input), with its saved tool list in `mcp-hub/tools.json` under user data.
- `apps/desktop/electron/mcp/bundled-mcp-servers.ts`: bundled definitions gain a scope (`chrome-devtools`: thread).
- `packages/pi-sdk-driver/src/bundled-mcp-extension.ts`:
  - local bundled servers are registered in `session_start` by hub URL with the token header;
  - pi-gui's hidden extension accepts the lifecycle's offer.
  - A new driver option, `sharedMcpServer`, asks main for a server's hub address. It is a plain callback while the driver runs in main.
- `packages/pi-sdk-driver/src/bundled-mcp.ts`: Settings' MCP status for hub servers connects through the hub.
- `plugins/lifecycle/extensions/lifecycle.ts`: backlog is offered on the event bus and registered locally only when nobody accepts.
- Test hooks under `PI_APP_TEST_MODE`: `mcpServers()` and `expireIdleMcpServers()`.
- Test fixture: `apps/desktop/tests/helpers/pid-mcp-server.mjs`.
- New tests:
  - `apps/desktop/tests/unit/mcp-hub.spec.ts`;
  - `apps/desktop/tests/core/shared-mcp-servers.spec.ts`;
  - `plugins/lifecycle/test/backlog-mcp.test.ts`.
- Docs: `docs/architecture.md`.
- Memory: one local server per scope instead of one per session. A browser server with its Chrome is about 1 GB of summed RSS (overstated by shared memory) per thread that used the browser in the last 10 minutes.

==================== FILE: design.md ====================

# Design

Draft for OpenSpec change `shared-mcp-servers` (backlog TASK-214). It was written during the design of TASK-147 (`pi-runtime-process`) and split out at the user's request. This change lands first and stands on its own: it works with today's driver, which runs in Electron's main process.

## Context

See proposal.md for why. Facts checked on 2026-12-07:

- **Processes on the user's machine.**
  - pi-gui's main process (the packaged app in `~/Downloads`, pid 28112) had 26 `backlog mcp start` children: a node wrapper plus a native `backlog` binary each, about 4 GB of summed RSS.
  - At that moment it had no bundled `chrome-devtools-mcp` children. The 14 `chrome-devtools-mcp` processes on the machine came from Claude Code sessions and were BackgroundOnly. The lead saw 27 bundled copies earlier, and the spike below reproduces their Dock icons.
- **The backlog server** is registered by the lifecycle built-in (`plugins/lifecycle/extensions/lifecycle.ts`, `registerBacklog`), pinned to the primary checkout with `BACKLOG_CWD`. pi starts it in every session of a project that has a backlog. It is not in the bundled list.
- **The bundled list** (`apps/desktop/electron/mcp/bundled-mcp-servers.ts`) holds three remote servers (Vercel, Cloudflare, OpenRouter) and one local one, `chrome-devtools`. The local one is started with the app's main executable and `ELECTRON_RUN_AS_NODE=1`, with `--headless --isolated`. `bundledMcpExtension` registers the switched-on servers in every session with `pi.registerMcpServer()`.
- **pi `docs/mcp.md`**, "Diagnose connection problems": "Pi connects every enabled server in the background when a session starts." Deferred servers are not waited for. A URL in a registration selects streamable HTTP. pi applies OAuth only to HTTP servers without an `Authorization` header. "A dropped connection is shown as disconnected and reconnects on the next call."

## Goals / Non-Goals

**Goals:** the number of local MCP processes follows scopes and use, not sessions. No MCP process in the Dock. pi stays unchanged, and `pi-sdk-driver` stays thin.

**Non-Goals:** see proposal.md. In addition, there is no cap on browser copies. A cap on concurrent work belongs to TASK-187.

## Spikes

Run in `/tmp/pi-runtime-spike`, on Electron 37.10.3, chrome-devtools-mcp 1.15.0 and pi 1.8.0.

| Question | Result |
| --- | --- |
| Why do browser servers appear in the Dock? | Launched as today, with the app's main executable and `ELECTRON_RUN_AS_NODE=1`, `lsappinfo` reports the server as type `Foreground`, named `chrome-devtools-mcp`. |
| Does the Helper executable avoid it? | The same server launched with `Electron Helper` (what `process.execPath` is inside a utility process) is type `UIElement`, with no Dock icon. The headless Chrome it starts is `BackgroundOnly`. `backlog` processes are not applications. |
| Can pi's session-start connection be answered without the real server? | Yes. Two real `PiSdkDriver` sessions connected to a 60-line HTTP hub registered by `url`. pi sent `initialize`, `notifications/initialized`, a `GET` for the SSE stream (answered 405) and `tools/list`, all answered from a cached tool list. **No real server was started.** |
| Does a real tool call work through the hub? | Yes. In a real pi turn with a scripted model, the model was offered the 33 cached tools and called `new_page`. The hub started the real server on that call and forwarded it, and the model received the page list. The registration carried an `Authorization` header, so pi started no OAuth flow. |
| Can a server be registered per session? | Yes. Registering from the extension's `session_start` handler, with the session id in the URL, gave each session its own path. The lifecycle already registers backlog asynchronously in `session_start`. |
| Does each path get its own server, isolated? | Yes. Two clients on two paths started two server processes. After A opened a page titled `page-of-A`, B's `list_pages` did not show it, and A's did. |
| Can one chrome-devtools-mcp serve several clients with isolated contexts? | No. It speaks stdio only, so one process has one client. It has one selected page per process, and `list_pages` lists every page of its browser. `new_page` takes an `isolatedContext` name, but the model chooses it, and the other pages stay visible. |
| What does one browser server cost? | 8 processes (node, Chrome and its helpers), about 1,040 MB of summed RSS with one page open. Summed RSS counts shared memory more than once, so the real cost is lower. |

## Decisions

- **Hub process.**
  - Main starts one MCP hub in its own utility process before the first session starts.
  - The hub listens on `127.0.0.1` at a port it picks on its first start and reuses after a restart.
  - It requires a random access token that main creates at startup. Sessions send the token as an `Authorization` header, so pi skips OAuth for hub servers.
  - Main restarts the hub after a crash, at the same address with the same token.

  Why its own process and not main:
  - a utility process's executable is the Helper, which keeps servers out of the Dock;
  - server output and crashes stay out of main;
  - once TASK-147 moves pi into per-family runtime processes, the hub belongs to no family, so a family crash cannot stop shared servers.

- **What goes through the hub.**
  - Local (stdio) servers pi-gui provides: the bundled `chrome-devtools` server, the lifecycle's `backlog` server, and test-mode bundled servers that are local.
  - The remote bundled servers start no local process and stay as they are.
  - Servers from the user's `mcp.json` keep pi's behaviour.
- **Scope** is part of a server's definition:
  - `app`: one copy;
  - `project`: one per primary checkout, so a worktree belongs to its project;
  - `thread`: one per session id.

  `chrome-devtools` is `thread` and `backlog` is `project`. A test server sets its own scope.

- **Registration.**
  - In each session's `session_start`, `bundledMcpExtension` calls a new driver option, `sharedMcpServer(name, scopeKey)`. Main answers with the hub URL for that server and scope key, plus the token header. The extension then calls `pi.registerMcpServer(name, { url, headers, exposure, description })`.
  - While the driver runs in main, `sharedMcpServer` is a plain callback. TASK-147 turns it into a call from the runtime process to main, with no other change.
  - The lifecycle does not import pi-gui. It offers its backlog definition on pi's event bus (`pi-gui:shared-mcp-server`), with the same accept pattern the desktop view bridge uses. When pi-gui's hidden extension accepts, the lifecycle registers nothing itself. In plain pi nobody accepts, and the lifecycle registers the local command as today.
  - Main lets the hub start only names in the bundled list, plus `backlog` from the lifecycle built-in.
- **First use.**
  - The hub answers `initialize` and `tools/list` from a saved tool list (`mcp-hub/tools.json` in user data). The list is keyed by server name and a fingerprint of command, arguments and the server file's modification time.
  - It starts the real server for a scope key on the first `tools/call`, and forwards calls over one MCP client per running copy.
  - With no saved list, it starts the server once to read the list. That copy then idles out like any other.
  - When a started server reports a different list, the hub saves it and sends `notifications/tools/list_changed` on each connected session's SSE stream. pi adds new tools and drops withdrawn ones.
- **Idle stop.** A running copy stops after **10 minutes** without a tool call (decided). Unit tests inject the idle clock. Core tests use the test hook `expireIdleMcpServers()`, available under `PI_APP_TEST_MODE` only. Switching a server off in Settings also stops its copies.
- **Not in the Dock.** The hub runs servers whose command is the app's main executable with its own `process.execPath` (the Helper), which macOS treats as a UI element. Other commands, such as `backlog`, run as they are; they are not applications.
- **Crashes.**
  - A server that exits fails its waiting calls with an error naming the server. pi shows that as a failed tool row, and the next call starts a new copy.
  - The hub's own crash ends its children. Main restarts the hub, and each session's next call reconnects, which pi does on its own for a dropped HTTP connection.
- **Status and sign-in.** Settings' MCP status for a hub server connects to the hub address, so a saved list answers it without starting the server. Sign-in, cards and switches for the remote servers are unchanged.
- **Test hooks.**
  - `mcpServers()` returns `{ name, scopeKey, pid }` for each running copy, and `expireIdleMcpServers()` ends the idle time of every copy. Both are available only under `PI_APP_TEST_MODE`.
  - The core spec's test server, `tests/helpers/pid-mcp-server.mjs`, is a stdio MCP server with a `whoami` tool that returns its pid and a `crash` tool that exits before answering. Core tests switch it on through `PI_APP_TEST_BUNDLED_MCP_SERVERS` with a scope.

### The browser server: one copy per thread (decided)

chrome-devtools-mcp cannot isolate clients inside one process (see the spikes above). The options were:

| Option | Isolation | Processes | Cost to build |
| --- | --- | --- | --- |
| **A. One copy per thread that uses the browser, started on its first browser call, stopped when idle (decided by the user)** | Full: own process and own throwaway Chrome profile | One node plus one Chrome per thread that used the browser in the last 10 minutes; none for other threads | Small: the hub's normal `thread` scope |
| B. One shared Chrome; per thread a chrome-devtools-mcp connected through a pi-gui CDP proxy that shows it only its own browser context | Cookies and storage per context; pages hidden by the proxy | One Chrome plus a small node process per browsing thread | Large: a CDP proxy that filters `Target.*` and attach traffic. Not spiked. Backlog spike **TASK-215**. |
| C. One copy per family (a lead and the threads it started) | None between a lead and its workers | One per browsing family | Small, but threads would share pages |

## Relation to TASK-147 (`pi-runtime-process`)

TASK-147 moves pi sessions into one runtime process per thread family, and lands after this change. It uses the hub unchanged:

- `sharedMcpServer` becomes a runtime-to-main call;
- the hub's address and token travel in the runtime configuration.

The scenario "a family runtime crash leaves shared MCP servers and other families' calls working" belongs to TASK-147's change, not to this one.

## Risks / Trade-offs

- [Browser copies grow with threads that browse] -> Idle stop after 10 minutes. TASK-215 explores one shared Chrome, and TASK-187 a cap on concurrent work.
- [The saved tool list goes stale after an update of a server] -> The fingerprint includes the server file's modification time, and a started server's list replaces the saved one and reaches connected sessions.
- [The hub's port is taken by another program after a hub crash] -> Rare. The hub then picks a new port, and sessions registered with the old address reconnect after their next `/reload` or reopening. Main logs the port change.
- [Any code in a session can emit the lifecycle's offer] -> Main accepts only `backlog` from the offer and validates its definition. Code in a session can already start processes itself.
- [A hub crash stops every running server] -> They start again on the next call. Calls in flight fail with an error.

## Migration Plan

There is no data migration. `mcp-hub/tools.json` is new and can be deleted at any time. Rollback is reverting the merge.

## Promise-to-scenario map

Every promise in proposal.md and this design is proven by a scenario of `shared-mcp-servers` (M). The measured process counts and memory are evidence, not promises. Option B is not part of this change.

| Promise | Scenarios |
| --- | --- |
| One copy per scope: app, project (worktrees included), thread | M "An app-wide server runs once for all threads", M "A per-project server runs once per project", M "Scope keys" |
| Lifecycle's backlog goes through the hub per project; plain pi unchanged | M "The lifecycle's backlog server goes through the hub" |
| Connect answered from the saved list; no start without a call | M "A thread that never calls a server starts none" |
| A missing list is read once, then idles out | M "A server without a saved tool list is started once to read it" |
| Idle stop after 10 minutes and start on the next call | M "An idle server stops and starts again on the next call", M "The idle time counts from the last call" |
| Changed tool lists reach sessions | M "A changed tool list reaches connected sessions" |
| Browser server per thread, no shared pages, also between a lead and its child | M "Two threads do not see each other's pages" |
| Not in the Dock; app-executable servers run with the hub's Helper executable | M "No MCP server is a foreground app on macOS", M "Servers that run with the app's executable use the hub's executable" |
| A server crash fails only its calls, visibly, and restarts on the next call | M "A server crash fails only its own call, visibly", M "A server crash leaves other servers running" |
| The hub restarts at the same address and token | M "The hub restarts at the same address" |
| Loopback only, access token required, no OAuth for hub servers | M "A request without the token is refused" |
| Switching off stops copies and hides tools | M "Switching a shared server off stops its copies", M "The switch still hides a bundled server" |
| Settings status, sign-in, cards, mcp.json precedence and the packaged app keep working | M "The bundled browser server works and shows in Settings", M "Signing in to a bundled server still works", M "The MCP card still appears and signs in", M "A user's mcp.json server still replaces a bundled one", M "The packaged app connects the bundled browser server" |

==================== FILE: tasks.md ====================

# Tasks

## 1. The hub

- [ ] 1.1 Write `apps/desktop/tests/unit/mcp-hub.spec.ts` first, with a fake clock and the fixture `apps/desktop/tests/helpers/pid-mcp-server.mjs` (a stdio MCP server with `whoami`, which returns its pid, and `crash`, which exits before answering). Name every unit test as in `specs/shared-mcp-servers/spec.md`. Verify the tests fail.
- [ ] 1.2 Add the hub in `apps/desktop/electron/mcp/hub/`. It:
  - answers streamable HTTP on `127.0.0.1` with the access token check;
  - answers `initialize` and `tools/list` from the saved list in `mcp-hub/tools.json`;
  - starts one copy per server and scope key on the first `tools/call`, or once to read a missing list;
  - forwards calls;
  - sends `tools/list_changed` on the SSE stream;
  - stops copies after 10 idle minutes;
  - runs servers defined with the app's executable with its own `process.execPath`;
  - fails the calls of a server that exits with an error naming it.
    Verify every `mcp-hub.spec.ts` test except the hub restart passes.
- [ ] 1.3 Start the hub from main as a utility process (a new electron-vite input) before the first session starts. Create the access token, keep the port across restarts, and restart the hub after a crash. Expose `mcpServers()` and `expireIdleMcpServers()` under `PI_APP_TEST_MODE`. Stop a server's copies when it is switched off. Verify "a crashed hub restarts at the same address" passes.

## 2. Sessions reach the hub

- [ ] 2.1 Add a scope to bundled server definitions (`chrome-devtools`: thread). Add the driver option `sharedMcpServer(name, scopeKey)`, answered by main with the hub URL and token header. Give `bundledMcpExtension` a `session_start` registration for each switched-on local server, and accept `pi-gui:shared-mcp-server` offers on pi's event bus, for `backlog` only. Point Settings' MCP status for hub servers at the hub. Verify the existing unit test "the bundled list names the four servers" still passes.
- [ ] 2.2 In the lifecycle plugin, offer the backlog definition (scope `project`, key = primary checkout) on the event bus. Register the local command only when no one accepts the offer. Write `plugins/lifecycle/test/backlog-mcp.test.ts` with "the backlog server goes through pi-gui's shared MCP hub when it is offered". Verify it and the existing `plugins/lifecycle/test/backlog.test.ts` pass.

## 3. Real-surface proof and docs

- [ ] 3.1 Write `apps/desktop/tests/core/shared-mcp-servers.spec.ts` with every core test named in the spec. Use the scripted OpenAI server, the pid test server with app and project scope through `PI_APP_TEST_BUNDLED_MCP_SERVERS`, and the real bundled `chrome-devtools` server for the browser scenarios. The macOS Dock test reads `lsappinfo` and skips only on other platforms, where no Dock exists. Verify each scenario's command passes, and that the existing `test:core:bundled-mcp`, `test:core:mcp-thread-card` and `test:prod:packaged-mcp-status` scenarios in the spec pass.
- [ ] 3.2 Document the hub in `docs/architecture.md`: an owner table row, scopes, the token, and that user `mcp.json` servers are unchanged. Verify `pnpm format:check` passes.

## 4. Integration

- [ ] 4.1 Run `pnpm check` and the full core suite `pnpm --dir apps/desktop run test:e2e:core`. Fix every failure, then run every scenario command once more and confirm each exits 0.
- [ ] 4.2 On the real Electron surface with a real provider, open several threads in one project with the lifecycle on, and use the browser in two of them. Count the `backlog mcp start` and `chrome-devtools-mcp` processes under the app, and check the Dock. Record what was run and the result in the pull request.

==================== FILE: specs/shared-mcp-servers/spec.md ====================

# Spec Delta

## Purpose

Runs each of pi-gui's own local MCP servers (the bundled Chrome DevTools server and the task lifecycle's backlog server) once per scope instead of once per thread, starts them only when a thread calls them, stops them when idle, and keeps them out of the Dock, so the number of MCP processes does not grow with the number of threads.

## ADDED Requirements

### Requirement: Local pi-gui MCP servers run once per scope

The system SHALL run each local MCP server that pi-gui provides through one shared MCP hub, in its own process outside Electron's main process, with at most one running copy per scope: one for the app, one per project (a project's worktrees count as the project), or one per thread. A server's scope SHALL be part of its definition. Servers from the user's `mcp.json` and remote bundled servers are not affected.

#### Scenario: An app-wide server runs once for all threads

- **WHEN** an app-wide test server whose tool reports its process id is switched on, and three threads each call that tool: a lead, its child thread, and a thread started from New thread
- **THEN** all three calls report the same process id, and the app's list of running MCP servers holds exactly one copy of that server
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/shared-mcp-servers.spec.ts -g "an app-wide server runs once for several threads"`

#### Scenario: A per-project server runs once per project

- **WHEN** a per-project test server whose tool reports its process id is switched on, two threads of project P call it (one in P's folder and one in a pi-gui worktree of P), and one thread of project Q calls it
- **THEN** both calls in P report the same process id, the call in Q reports another, and exactly two copies of the server run
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/shared-mcp-servers.spec.ts -g "a per-project server runs once per project, worktrees included"`

#### Scenario: Scope keys

- **WHEN** the hub is asked for the copy that serves an app-wide, a per-project and a per-thread server, for sessions in two threads of one project folder, in a worktree of that project, and in another project
- **THEN** the app-wide server has one key for all of them, the per-project server has one key per project with the worktree under its project, and the per-thread server has one key per thread
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "scope keys group sessions by app, project and thread"`

#### Scenario: The lifecycle's backlog server goes through the hub

- **WHEN** the lifecycle loads in a project that has a backlog, once with pi-gui's shared MCP hub offered on pi's event bus and once without it
- **THEN** with the hub, the backlog server is registered by the hub's URL as a per-project server for the project's primary checkout, and no local command is registered
- **AND** without the hub, the backlog server is registered as the local `backlog mcp start` command, as before
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-mcp.test.ts "the backlog server goes through pi-gui's shared MCP hub when it is offered"`

### Requirement: A shared server starts on first use and stops when idle

The system SHALL answer a session's connection to a shared server from the server's saved tool list, and SHALL start the server only when a thread calls one of its tools. A server whose tool list is not yet saved SHALL be started once to read it. A running copy SHALL stop after an idle time with no tool call, and start again on the next call. A changed tool list SHALL replace the saved one and reach the sessions connected to the server.

#### Scenario: A thread that never calls a server starts none

- **WHEN** the test server's tool list is already saved, no copy of it runs, two new threads are opened and a message is sent in each that calls no MCP tool, and Settings is opened
- **THEN** no copy of the server is started, and Settings shows the server as connected with its tool count
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/shared-mcp-servers.spec.ts -g "a thread that never calls a shared server starts no copy of it"`

#### Scenario: An idle server stops and starts again on the next call

- **WHEN** a thread calls the test server, the test hook expires the idle time of running MCP servers, and the thread calls the server again
- **THEN** after the expiry no copy of the server runs, and the second call reports a new process id
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/shared-mcp-servers.spec.ts -g "an idle shared server stops and starts again on the next call"`

#### Scenario: The idle time counts from the last call

- **WHEN** on a test clock a server is called, the clock advances to just before the idle time, the server is called again, and the clock advances once more by the same amount and then past the idle time
- **THEN** the server keeps running until the idle time has passed since its last call, and is stopped after that
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a shared server stops once the idle time has passed since its last call"`

#### Scenario: A server without a saved tool list is started once to read it

- **WHEN** the hub has no saved tool list for a server and two sessions connect to it
- **THEN** the server is started once, both sessions receive its tools, the list is saved, and after the idle time no copy runs and a later session connects without starting one
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a server without a saved tool list is started once to read it"`

#### Scenario: A changed tool list reaches connected sessions

- **WHEN** a server is started for a call and reports a tool list that differs from the saved one
- **THEN** the saved list is replaced, every session connected to that server is told its tool list changed, and a new connection receives the new list
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a changed tool list replaces the saved one and reaches connected sessions"`

### Requirement: The browser server keeps each thread apart

The system SHALL give each thread that uses the bundled Chrome DevTools server its own copy, with its own browser profile, so no thread sees another thread's pages, cookies or selected page, also between a lead and the threads it started.

#### Scenario: Two threads do not see each other's pages

- **WHEN** a lead thread and its child thread both use the bundled Chrome DevTools server, the lead opens a local page with a known title, and the child then lists its pages
- **THEN** the child's page list does not contain the known title, the lead's does, and the two threads' browser servers have different process ids
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/shared-mcp-servers.spec.ts -g "two threads using the browser server do not see each other's pages"`

### Requirement: MCP server processes stay out of the Dock

The system SHALL start shared MCP servers so that they do not register as foreground applications. A server that runs with the app's own executable SHALL run with the executable of the hub's process, which macOS treats as a background helper.

#### Scenario: No MCP server is a foreground app on macOS

- **WHEN** on macOS the bundled Chrome DevTools server and the test server are running for threads
- **THEN** `lsappinfo` reports neither server process nor the Chrome it started as a "Foreground" application
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/shared-mcp-servers.spec.ts -g "shared MCP server processes are not foreground apps on macOS"`

#### Scenario: Servers that run with the app's executable use the hub's executable

- **WHEN** the hub starts a server whose definition names the app's main executable as its command
- **THEN** the process is started with the hub process's own executable and the same arguments and environment
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a server defined with the app's executable runs with the hub's executable"`

### Requirement: Crashed servers and a crashed hub recover

A crash of one shared server SHALL fail only the tool calls waiting on it, with an error that names the server, and its next call SHALL start it again. The system SHALL restart the hub itself after it crashes, at the same address with the same access token.

#### Scenario: A server crash fails only its own call, visibly

- **WHEN** a thread calls the test server's tool that makes the server exit before it answers, and then calls the server's process id tool
- **THEN** the first tool row in the thread shows a failure whose text names the server, and the second call succeeds with a new process id
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/shared-mcp-servers.spec.ts -g "a shared server that crashes fails only its own call and starts again"`

#### Scenario: A server crash leaves other servers running

- **WHEN** two shared servers are running and one exits while a call to it waits
- **THEN** that call fails with an error naming the server, the other server keeps running and answers calls
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a crashed server fails its waiting calls and leaves other servers running"`

#### Scenario: The hub restarts at the same address

- **WHEN** the hub process exits unexpectedly while a session is connected to one of its servers
- **THEN** main starts a new hub that listens at the same address with the same access token, and the session's next call to the server succeeds
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a crashed hub restarts at the same address"`

### Requirement: Only pi-gui can use the hub

The system SHALL listen for hub connections only on the loopback interface, and SHALL refuse every request that does not carry the hub's access token. The token SHALL be known only to pi-gui's own processes, and sessions SHALL send it as a header, so pi starts no sign-in for hub servers.

#### Scenario: A request without the token is refused

- **WHEN** a client sends an MCP request to a hub server's address without the token, with a wrong token, and with the right token
- **THEN** the first two are refused with status 401 and start no server, and the third is answered
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "the hub refuses requests without its access token"`

### Requirement: Settings, status cards and sign-in keep working

The system SHALL keep the Settings switches, the MCP status in Settings and the sidebar, the MCP cards in threads, and MCP sign-in working with shared servers. Switching a shared server off SHALL stop its running copies.

#### Scenario: Switching a shared server off stops its copies

- **WHEN** a thread has called the test server and the server is switched off in Settings, and the thread then runs `/reload`
- **THEN** no copy of the server runs, and the model's next request does not list the server's tools
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/shared-mcp-servers.spec.ts -g "switching a shared server off stops its running copies"`

#### Scenario: The bundled browser server works and shows in Settings

- **WHEN** the bundled Chrome DevTools server is switched on and a thread opens a local page with it and takes a snapshot
- **THEN** Settings shows the server as connected with its tool count, and the thread shows the page's known text
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "a thread reads a local page through the bundled chrome devtools server"`

#### Scenario: The switch still hides a bundled server

- **WHEN** a bundled server is switched off in Settings
- **THEN** threads no longer offer its tools and the sidebar badge no longer counts it
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "switching a bundled server off hides it from threads and the badge"`

#### Scenario: Signing in to a bundled server still works

- **WHEN** the user signs in to a bundled server that needs sign-in
- **THEN** the server connects and its credentials are stored
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "signing in to a bundled server connects it and stores the credentials"`

#### Scenario: The MCP card still appears and signs in

- **WHEN** a thread starts while a server needs sign-in, and the user signs in from the card in the thread
- **THEN** the thread is unblocked and its next turn uses the server
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "signing in from the card unblocks the thread and the next turn uses the server"`

#### Scenario: A user's mcp.json server still replaces a bundled one

- **WHEN** the user's `mcp.json` defines a server with a bundled server's name
- **THEN** threads use the `mcp.json` server and the bundled one receives no request
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "an mcp.json server with a bundled server's name replaces it"`

#### Scenario: The packaged app connects the bundled browser server

- **WHEN** the packaged app starts with a PATH of only system directories
- **THEN** Settings shows the bundled Chrome DevTools server as connected with its tool count
- **Verified by:** `pnpm --dir apps/desktop run test:prod:packaged-mcp-status -g "packaged app connects the bundled chrome devtools server"`
