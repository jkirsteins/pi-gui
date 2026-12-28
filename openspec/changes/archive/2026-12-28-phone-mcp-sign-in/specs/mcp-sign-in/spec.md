## ADDED Requirements

### Requirement: A thread whose run waits for an MCP server needs the user

While a tool call or a `request_mcp_server` call of a thread waits on its MCP card, the app state SHALL list one wait for each server the run still waits for, with an id that stays the same until that wait ends. The thread SHALL have the waiting mark while it has a wait, role workers and workflow subtask leads included, and the mark SHALL roll up to its parents. The wait SHALL end when the server is connected in the thread or skipped, and when the run stops.

#### Scenario: A wait starts once, follows its row and ends with its hold

- **WHEN** the MCP cards of thread A list "srv" as needing sign-in and "down" as failed, one call that names "srv" and then a second call that names "srv" wait at the same time, and then in this order: a sign-in of "srv" starts on the Mac; it fails with "The user denied access"; a sign-in of "srv" starts on the phone; its link becomes known; the folder's state says "srv" is connected while A's own reconnect runs; and the reconnect succeeds
- **THEN** "wait started" is reported exactly once, with "srv", when the app state already lists the wait
- **AND** the wait's state is, in this order, `needs-sign-in`, `on-mac`, `needs-sign-in` with the error "The user denied access", `starting`, `sign-in-open` with the link and its redirect address, `checking`, and then A has no wait; the id is the same each time
- **WHEN** a call waits for "down" and the server is skipped, and then another call waits for a third server that needs a sign-in without OAuth and its run is stopped
- **THEN** the wait for "down" has the state `failed` with its error and ends at the skip, and the wait for the third server has the state `failed` and ends at the stop
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts -g "a wait starts once, follows its row and ends with its hold"`

#### Scenario: A waiting thread has the waiting mark and its parents too

- **WHEN** an app state has a task lead T with a reviewer R, a workflow thread F with a subtask lead L, and a thread A, none with an open dialog, and R, L and A each have a wait for an MCP server
- **THEN** the sidebar model marks R, T, L, F and A as waiting and gives none of them a quick answer, and the phone badge counts T, F and A
- **AND** without the waits it marks none of them and the badge count is 0
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts -g "a thread waiting for an MCP server has the waiting mark and so do its parents"`

### Requirement: A sign-in started on the phone is finished on the Mac

A sign-in started from the phone SHALL be finished with the redirect URL that the phone sends, and SHALL NOT open a browser on the Mac, for servers in `mcp.json` and for bundled servers. If a sign-in of the same server is open on the Mac, it SHALL be cancelled and SHALL have ended before the phone's starts. The redirect URL SHALL NOT be written to a log, the transcript, a notification or a push.

#### Scenario: A sign-in on the phone continues the waiting run

- **WHEN** the real desktop app, with phone access on a local relay, a stub browser and a paired test phone at the newest protocol version, has a thread with server "srv" from `mcp.json` that needs sign-in, its window hidden, and a message is sent whose model calls a tool of "srv" and then answers with its result
- **THEN** the test phone gets the thread with `needs_you` and one wait for "srv" in the state `needs_sign_in`, and the notification log holds exactly one entry for the thread, `Waiting for MCP server "srv"`
- **WHEN** the test phone sends `sign_in`, the sign-in server is set to deny, and the test opens the wait's link, takes the redirect from the answer without following it, and the test phone sends it as `finish_sign_in`
- **THEN** the wait goes back to `needs_sign_in` with an error that contains "denied access", and the notification log still holds exactly one entry for the thread
- **WHEN** the test phone sends `sign_in` again, the sign-in server is set to approve, and the test does the same with the new link
- **THEN** the wait goes away, `needs_you` ends, the same run goes on without a new user message, the server gets one tool call, and the transcript has the answer
- **AND** the stub browser was never opened, and neither redirect URL nor its `code` is in the app's output, the thread's session file or the notification log
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-mcp-sign-in.spec.ts -g "a sign-in on the phone continues the waiting run"`

#### Scenario: A bundled server signs in from the phone without the Mac's browser

- **WHEN** the bundled sign-in of the real driver runs against a local OAuth MCP server with a stub browser first on `PATH` and `openBrowser` false, and the test takes the redirect from the link's answer and gives it to `finishSignIn` of an `McpStatusOwner` that runs this sign-in as a phone sign-in
- **THEN** the server's state is `connected`, one token was issued and the stub browser was never opened
- **AND** the same sign-in started on the Mac opens the stub browser once
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts -g "a bundled server signs in from the phone without the Mac's browser"`

#### Scenario: A phone sign-in takes over from one on the Mac and refuses a link it cannot catch

- **WHEN** an `McpStatusOwner` has a sign-in of "srv" open that was started on the Mac, and a phone sign-in of "srv" is started
- **THEN** the Mac's sign-in is aborted, the phone's `pi mcp login` starts only after the first one ended, its `PATH` starts with a folder whose `open` links to `/usr/bin/true`, and the folder's state shows one sign-in, marked as from the phone, with no error
- **AND** a second start from the phone while it runs starts nothing
- **WHEN** a phone sign-in's link has a `redirect_uri` that is not a loopback `http:` address with a port, or the link itself is a `file:` address
- **THEN** the sign-in is cancelled, no link is given to the phone, and the server's error is "This server's sign-in works only on the Mac."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts -g "a phone sign-in takes over from one on the Mac and refuses a link it cannot catch"`

### Requirement: The Mac delivers only the running phone sign-in's own redirect

The Mac SHALL accept a redirect URL from the phone only while a phone sign-in of that server runs, and only when it has exactly the protocol, host, port and path of that sign-in's own `redirect_uri` and exactly one `state`, equal to the one in the sign-in link. The Mac SHALL then send one GET to that sign-in's own loopback address with only the query from the phone, and SHALL NOT follow a redirect.

#### Scenario: Only the running phone sign-in's own redirect is delivered

- **WHEN** an `McpStatusOwner` has a phone sign-in of "srv" whose link has the `redirect_uri` `http://localhost:<port>/cb/x` and the state "s1", a recording HTTP server listens on `127.0.0.1:<port>` and answers with a redirect to another recording server, and `finishSignIn` gets in turn: another port, another path, `https:`, the host `127.0.0.1`, a host that is not loopback, user info before the host, the state "s2", no state, and two states
- **THEN** each is refused with "The sign-in page returned an unexpected address. Try again.", no server gets a request, and the sign-in still runs
- **WHEN** it gets `http://localhost:<port>/cb/x?code=c1&state=s1`
- **THEN** the first server gets exactly one request, `GET /cb/x?code=c1&state=s1`, and the other server gets none
- **WHEN** `finishSignIn` is called for a sign-in started on the Mac, and for a server with no sign-in
- **THEN** both are refused with "This sign-in is no longer running. Try again." and no server gets a request
- **WHEN** the listener is closed and a phone sign-in gets its right redirect with the code "c0de-secret"
- **THEN** it is refused with "The Mac could not finish the sign-in. Try again.", and nothing the test captured from the console contains "c0de-secret"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts -g "only the running phone sign-in's own redirect is delivered"`
