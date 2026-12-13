# shared-mcp-servers Specification

## Purpose

Runs each of pi-gui's own local MCP servers (the bundled Chrome DevTools server and the task lifecycle's backlog server) once per scope instead of once per thread, starts them only when a thread uses them, stops them when idle, and keeps them out of the Dock, so the number of MCP processes does not grow with the number of open threads.

## Requirements

### Requirement: Local pi-gui MCP servers run once per scope

The system SHALL run each local MCP server that pi-gui provides through one shared MCP hub process that belongs to no thread, with at most one running copy per scope key. A server's scope SHALL be part of its definition: `app`, `project` (a pi-gui worktree counts as its project) or `thread`. Sessions SHALL reach a shared server through `pi.registerMcpServer` with the hub's address. Servers from the user's `mcp.json` and remote bundled servers are not affected.

#### Scenario: An app-wide server runs once for threads in several families

- **WHEN** an app-wide test server whose `whoami` tool reports its process id is switched on, and three threads call `whoami`: a lead thread, a child thread it started, and a standalone thread in another family
- **THEN** all three calls report the same process id, and the app's list of running MCP server copies holds exactly one copy of that server
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "an app-wide server runs once for threads in several families"`

#### Scenario: A per-project server runs once per project

- **WHEN** a per-project test server whose `whoami` tool reports its process id is switched on, two threads of project P call it (one in P's folder and one in a pi-gui worktree of P), and one thread of project Q calls it
- **THEN** both calls in P report the same process id, the call in Q reports another one, and exactly two copies of the server run
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "a per-project server runs once per project with worktrees included"`

#### Scenario: Scope keys

- **WHEN** main computes the scope key of an app-wide, a per-project and a per-thread server for sessions in two threads of one project folder, in a pi-gui worktree of that project, and in another project
- **THEN** the app-wide server has one key for all of them, the per-project server has one key per project with the worktree under its project, and the per-thread server has one key per thread
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/shared-mcp-servers.spec.ts -g "scope keys group sessions by app, project and thread"`

### Requirement: The lifecycle's backlog server is offered to pi-gui

The lifecycle SHALL offer its backlog server on pi's event bus as a `project` server of the primary checkout before it registers anything. When pi-gui accepts the offer, the lifecycle SHALL register the server by the hub address it was given. When nobody accepts, or the address fails, it SHALL register the local `backlog mcp start` command as before. pi-gui SHALL accept only that backlog offer.

#### Scenario: The lifecycle offers its backlog server to pi-gui

- **WHEN** the lifecycle starts in a session of a project that has a backlog, and a listener on pi's event bus accepts the `pi-gui:shared-mcp-server` offer with a hub address
- **THEN** the offer names `backlog`, scope `project` and the project's primary checkout, and carries the local `backlog mcp start` definition; the lifecycle registers `backlog` with the hub address and headers it was given, keeps its description, exposure and tool exposure, and registers no local command
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-mcp.test.ts "the backlog server goes through the shared MCP hub when the offer is accepted"`

#### Scenario: Without pi-gui the backlog server starts locally as before

- **WHEN** the lifecycle starts in a session of a project that has a backlog, and nobody accepts its offer, as in plain pi
- **THEN** the lifecycle registers `backlog` as the local `backlog mcp start` command with `BACKLOG_CWD` set to the primary checkout, as before this change
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-mcp.test.ts "without an accepted offer the backlog server is registered as the local command"`

#### Scenario: A failed hub address falls back to the local backlog server

- **WHEN** the offer is accepted but the hub address it was given fails
- **THEN** the lifecycle registers `backlog` as the local command, so the thread still has its backlog tools
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-mcp.test.ts "a failed hub address falls back to the local backlog command"`

#### Scenario: The driver passes offers between pi's event bus and main

- **WHEN** a session's extension emits a `pi-gui:shared-mcp-server` offer, once when main gives an address for it and once when main declines it
- **THEN** in the first case the offer's `accept` is called, before `emit` returns, with main's address; in the second case `accept` is not called
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/bundled-mcp-extension.test.mts "an offer on the event bus is accepted with the address main gives and left alone when main declines"`

#### Scenario: Main accepts only the backlog offer

- **WHEN** main is asked for an address for a `backlog` offer with scope `project` that runs `backlog mcp start` from the offered path, for the same offer naming another `backlog` file, for an offer with another command, arguments or environment, and for an offer with any other name
- **THEN** it gives a hub address for the first two, keyed by the offered project, and both run the `backlog` executable main resolved itself, never the offered path; it declines the rest
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/shared-mcp-servers.spec.ts -g "main accepts only the backlog offer"`

### Requirement: A shared server starts on first use and stops when idle

The system SHALL answer a session's `initialize` and `tools/list` for a shared server from the server's saved answers, and SHALL start the server only when a thread uses it: any other request, such as a tool call or a resource read. A running copy SHALL stop when no request has been in flight for an idle time of 10 minutes, and start again on the next use.

#### Scenario: A thread that never uses a shared server starts none

- **WHEN** the test server's answers are already saved, no copy of it runs, two new threads are opened and a message is sent in each that calls no MCP tool, and Settings is opened
- **THEN** no copy of the server is started, and Settings shows the server as connected with its tool count
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "a thread that never calls a shared server starts no copy of it"`

#### Scenario: An idle server stops and starts again on the next call

- **WHEN** a thread calls the test server, the test hook ends the idle time of running MCP server copies, and the thread calls the server again
- **THEN** after the hook no copy of the server runs, and the second call reports a new process id
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "an idle shared server stops and starts again on the next call"`

#### Scenario: The idle time counts from the last use

- **WHEN** on a test clock a server is called, the clock advances to just before the idle time, the server is called again, the clock advances by the same amount again and then past the idle time, and a second server has a call still running when the clock passes its idle time
- **THEN** the first server keeps running until the idle time has passed since its last call and is stopped after that, and the second server is not stopped while its call runs
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a shared server stops once the idle time has passed since its last call"`

### Requirement: The hub keeps each server's answers

The hub SHALL save each server's `initialize` answer and tool list. A server with no saved answers SHALL be started once to read them, and that copy SHALL stop once they are saved. A changed tool list SHALL replace the saved one and reach the sessions connected to the server.

#### Scenario: A server without saved answers is started once to read them

- **WHEN** the hub has no saved answers for a server and two sessions connect to it at the same time
- **THEN** the server is started once, both sessions receive its tools, the answers are saved, that copy stops, and a later session connects without starting a copy
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a server without saved answers is started once to read them"`

#### Scenario: Instructions and resources reach sessions through the hub

- **WHEN** a session connects to a server whose saved answers include instructions and the resources capability, and then reads one of the server's resources
- **THEN** the connection receives the saved instructions and resources capability without starting a copy, and the read starts a copy and returns the resource's contents
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "saved instructions and resources reach sessions and a resource read starts the server"`

#### Scenario: A changed tool list reaches connected sessions

- **WHEN** a server is started for a call and reports a tool list that differs from the saved one
- **THEN** the saved list is replaced, every session connected to that server gets `notifications/tools/list_changed` on its event stream, and a new `tools/list` returns the new list
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a changed tool list replaces the saved one and reaches connected sessions"`

### Requirement: The browser server keeps each thread apart

The system SHALL run the bundled Chrome DevTools server with scope `thread`, so each thread that uses it has its own copy with its own throwaway browser profile, and no thread sees another thread's pages, cookies or selected page, also between a lead and its own child threads.

#### Scenario: Two threads do not see each other's pages

- **WHEN** a lead thread and its child thread both use the bundled Chrome DevTools server, the lead opens a local page with a known title, and the child then lists its pages
- **THEN** the child's page list does not contain the known title, the lead's does, and the two threads' browser servers have different process ids
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "two threads using the browser server do not see each other's pages"`

### Requirement: MCP server processes stay out of the Dock

The system SHALL start shared MCP servers so that they do not register as foreground applications. A server whose command is the app's main executable SHALL run with the hub process's own executable, which macOS treats as a background helper, with the same arguments and environment.

#### Scenario: No shared MCP server is a foreground app on macOS

- **WHEN** on macOS a thread has used the bundled Chrome DevTools server, so its copy and the Chrome it started are running
- **THEN** `lsappinfo` reports none of those processes as a `Foreground` application
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "shared MCP server processes are not foreground apps on macOS"`

#### Scenario: Servers defined with the app's executable use the hub's executable

- **WHEN** the hub, told that the app's executable is a path that does not exist, starts a server whose definition names that path as its command
- **THEN** the server is started with the hub process's own executable and the same arguments and environment, and its tool call succeeds
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a server defined with the app's executable runs with the hub's executable"`

### Requirement: Crashes stay inside one server

A shared server that exits SHALL fail only the requests waiting on it, with an error that names the server, and its next use SHALL start a new copy. Other servers SHALL keep running. Main SHALL restart a hub that exits, with a new access token. Open sessions SHALL drop the old address at once and register the new one, without being reopened.

#### Scenario: A server crash fails only its own call, visibly

- **WHEN** a thread calls the test server's `crash` tool, which makes the server exit before it answers, and then calls its `whoami` tool
- **THEN** the first tool row in the thread shows a failure whose text names the server, and the second call succeeds with a new process id
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "a shared server that crashes fails only its own call and starts again"`

#### Scenario: A server crash leaves other servers running

- **WHEN** two shared servers are running and one exits while a call to it waits
- **THEN** that call fails with an error naming the server, and the other server keeps its process and answers calls
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "a crashed server fails its waiting calls and leaves other servers running"`

#### Scenario: The hub restarts at the same address

- **WHEN** a thread has called the app-wide test server and the hub process is killed
- **THEN** the copy the old hub started is gone, main starts a new hub process that listens on the same port, and the thread's next call to the server succeeds with a new process id
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "a crashed hub restarts at the same address"`

#### Scenario: No session sends to the old port once main has seen the hub exit

- **WHEN** a thread has called the app-wide test server, the hub process is killed, another program takes the hub's port, main has seen the hub exit, and the thread calls the server before the next hub is ready and again after it is
- **THEN** the first call reaches the other program as nothing (the thread has no registration to the old port), the second succeeds through the new hub on another port with a new process id, the other program receives no call and no valid token, and the new hub refuses the old token
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "once main has seen the hub exit no session sends a call or a token to the old port"`

### Requirement: Only pi-gui can use the hub

The system SHALL listen for hub connections only on `127.0.0.1`, and SHALL refuse every request that does not carry the hub's access token. Main SHALL create a new token for every hub it starts and give it only to the hub and to the registrations it hands sessions, which send it as an `Authorization` header so pi starts no sign-in for hub servers. The hub SHALL answer only routes main has defined.

#### Scenario: A request without the token is refused

- **WHEN** a client sends a request of every method to a defined hub route and to a status route without a token, with a wrong token, and with the right token, also while carrying a valid session id, and sends one with the right token to a route main has not defined
- **THEN** the first two are refused with status 401 and start no server, the third is answered, and the fourth is refused with status 404
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-hub.spec.ts -g "the hub refuses requests without its access token"`

### Requirement: Settings, switches and sign-in keep working

The system SHALL keep the Settings switches, the MCP status in Settings and the sidebar badge, the MCP cards in threads, MCP sign-in and the `mcp.json` precedence working with shared servers. Settings SHALL read a hub server's status from its saved answers. Switching a shared server off SHALL stop its running copies.

#### Scenario: Switching a shared server off stops its copies

- **WHEN** a thread has called the test server and the server is switched off in Settings
- **THEN** no copy of the server runs, and the thread's next model request lists none of the server's tools
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "switching a shared server off stops its running copies"`

#### Scenario: The bundled browser server works through the hub and shows in Settings

- **WHEN** the bundled Chrome DevTools server is switched on and a thread opens a local page with it and takes a snapshot
- **THEN** Settings shows the server as connected with its tool count, the thread shows the page's known text, and the app's list of MCP server copies holds the browser copy as a child of the hub process
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "a thread reads a local page through the bundled chrome devtools server"`

#### Scenario: The switch still hides a bundled server

- **WHEN** a thread is open and a bundled server is switched off in Settings
- **THEN** the thread no longer finds its tools and the sidebar badge no longer counts it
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

- **WHEN** the user's `mcp.json` defines a server with the name of a shared local server, which the hub would otherwise run, and a thread calls that server's tool
- **THEN** the thread uses the `mcp.json` server, and the hub starts no copy of the shared server, not even to read its answers
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "an mcp.json server with the name of a shared server replaces its hub registration"`

#### Scenario: The packaged app runs the browser server through its hub

- **WHEN** the packaged app starts with a PATH of only system directories and no saved server answers
- **THEN** Settings shows the bundled Chrome DevTools server as connected with its tool count, the packaged hub's utility process runs, and the hub has saved the server's answers
- **Verified by:** `pnpm --dir apps/desktop run test:prod:packaged-mcp-status -g "packaged app connects the bundled chrome devtools server"`

### Requirement: The lifecycle's backlog server loads no tool up front

The lifecycle SHALL register its backlog server with `deferred` exposure and SHALL NOT set a per-tool exposure for any backlog tool. Every backlog tool is then found and loaded with `tool_search`, like the tools of other deferred servers.

#### Scenario: Every backlog tool is deferred

- **WHEN** the lifecycle starts in a session of a project that has a backlog, once with its offer accepted by a hub address and once with nobody accepting it
- **THEN** in both cases the offered definition and the registered `backlog` server have `deferred` exposure and no tool exposure
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-mcp.test.ts "the backlog server keeps every backlog tool deferred"`
