## ADDED Requirements

### Requirement: Only a request makes a run wait for an MCP server

A tool call other than `request_mcp_server` SHALL run without waiting on the thread's MCP card, and SHALL NOT be refused because of the card, whatever its name and input are. This holds for calls of the agent and for calls made from a codemode script.

#### Scenario: Calls that only mention a signed-out server run at once

- **WHEN** a thread's card lists server "srv" as needing sign-in, the folder also has the connected server "other" with an `echo` tool, and a message is sent whose model calls, one after another, `tool_search` with the query "srv echo", `mcp__other__echo` with the text "direct srv", `codemode` with a script that calls `mcp__other__echo` with the text "script srv", and `codemode` with a script that joins "s" and "rv" when it runs and calls `mcp__other__echo` with the text "built srv", and then answers, and nobody touches the card
- **THEN** the run ends with the model's answer, "other" received exactly the three `echo` calls with the texts "direct srv", "script srv" and "built srv", the card's header says "Not needed yet", and the row for "srv" shows no waiting note and still offers Sign in and Skip

### Requirement: Real models ask for the servers they need and for no others

The repository SHALL have a command that gives real models small tasks in a thread where servers "vercel" and "openrouter" need sign-in, with the app's own note text, server descriptions and `request_mcp_server` tool. The command SHALL exit with 0 only when every model it was told to test reaches the pass mark. A run that ended with a provider error or with no answer SHALL count as not run, never as a pass.

#### Scenario: Three models ask when they need a server and stay quiet when they do not

- **WHEN** the command runs with `claude-bridge/claude-opus-5-6`, `claude-bridge/claude-sonnet-5-6` and `openai-codex/gpt-6.2-sol`, each getting five runs of "What is my OpenRouter credit balance right now?" and of a request for the logs of a failed production deployment from "our hosting account", and three runs each of saving a text that mentions OpenRouter and Cloudflare to a file, finding the file that sets the OpenRouter base URL, and adding a function to a file
- **THEN** for each model, in at least four of the five runs of the first task the first server asked for is "openrouter", in at least four of the five runs of the second it is "vercel", and no run of the other three tasks asks for a server

#### Scenario: The command does not pass on missed requests, stray requests or runs that did not happen

- **WHEN** the command's verdict is asked about full results at the pass mark; the same with one more missed request in one needs-a-server task of one model; the same with the wrong server asked for first instead; the same with one request in one task that needs no server; the same with one run that ended with a provider error; the same with one run missing; and no results at all
- **THEN** the exit code is 0 for the first, 1 for the next three, and 2 for the last three, and each verdict other than the first names the model and the task at fault, or says that nothing ran

## MODIFIED Requirements

### Requirement: The agent can ask for a server that needs attention

`request_mcp_server` with the name of a server whose row on the thread's card is open SHALL wait until that server is reconnected in the thread by a sign-in or a Check again, or is skipped, and its result SHALL say which. While it waits, the row and the card SHALL show that the agent is waiting. Stop SHALL end the wait and the run. For a server with no open row, or an unknown name, it SHALL answer at once with that fact and the current list of servers that need the user.

#### Scenario: The request tool waits and Sign in continues the run

- **WHEN** a thread's card lists bundled server "srv" with `deferred` exposure as needing sign-in, a message is sent whose model calls `tool_search` with the query "model prices", then calls `request_mcp_server` with `{ "server": "srv" }`, then calls `tool_search` with the query "echo", calls the found tool, and answers with its result, and Sign in is clicked on the row while the request waits and the browser approves access
- **THEN** while the request waits the row shows the waiting note, the card's header says "Waiting for you", and the model gets no further request for 3 seconds; after the sign-in the request's result says "srv" is connected, the same run goes on without a new user message, the server receives one `echo` call, the thread shows the answer with the server's result, and the row no longer shows the waiting note

#### Scenario: Skip answers the request tool

- **WHEN** `request_mcp_server` waits on the card for server "srv" as in the scenario above, and Skip is clicked on the row
- **THEN** the request's result contains `MCP server "srv" is not available in this thread`, the run finishes with the model's answer, the server receives no tool call, and the row shows the server as skipped

#### Scenario: Check again answers the request tool for a failed server

- **WHEN** a thread's card lists bundled server "down" as failed because nothing answers at its URL, a message is sent whose model calls `tool_search` with the query "model prices", then calls `request_mcp_server` with `{ "server": "down" }`, then calls `tool_search` with the query "echo", calls the found tool, and answers with its result, a server then starts answering at that URL while the request waits, and Check again is clicked on the row
- **THEN** the request's result says "down" is connected, the same run goes on without a new user message, the server receives one `echo` call, and the thread shows the answer with the server's result

#### Scenario: Stop ends a waiting run

- **WHEN** `request_mcp_server` waits on the card for server "srv", and the composer's Stop run button is clicked
- **THEN** the thread is no longer running, the model gets no further request for 3 seconds, the server receives no tool call, and the row shows no waiting note and still offers Sign in and Skip

#### Scenario: A request for a server with no open row or an unknown name answers at once

- **WHEN** a thread's card has row "oauth" that needs sign-in, the folder also has connected server "works", and `request_mcp_server` is called in that thread for "works" and for "nope", and in a thread with no card for "works"; a thread's card has row "gone" that was skipped and row "oauth" that needs sign-in, and `request_mcp_server` is called for "gone"; and, with the app's MCP status owner whose first read of the folder's servers has not finished, `request_mcp_server` is called for "works" and for "nope" before and after that read lists "works" as connected
- **THEN** each call returns at once; the result for "works" starts with `MCP server "works" does not need sign-in or a reconnect in this thread.` and then lists "oauth (needs sign-in)" and names `request_mcp_server`; the result for the unknown name "nope" is exactly the result for "works" with "nope" in place of "works", and neither result contains the word "connected" or says the thread has no server of that name; the result in the thread with no card is `MCP server "works" does not need sign-in or a reconnect in this thread.`, an empty line, and `No MCP server in this thread needs the user now.`; the result for "gone" contains `MCP server "gone" is not available in this thread` and lists "oauth (needs sign-in)"; and before and after the read, the results for "works" and for "nope" are each `MCP server "<name>" does not need sign-in or a reconnect in this thread.`, an empty line, and `No MCP server in this thread needs the user now.`, so a name the folder has and an unknown name get the same answer

### Requirement: A thread whose run waits for an MCP server needs the user

While a `request_mcp_server` call of a thread waits on its MCP card, the app state SHALL list one wait for each server the run still waits for, with an id that stays the same until that wait ends. The thread SHALL have the waiting mark while it has a wait, role workers and workflow subtask leads included, and the mark SHALL roll up to its parents. The wait SHALL end when the server is connected in the thread or skipped, and when the run stops.

#### Scenario: A wait starts once, follows its row and ends with its hold

- **WHEN** the MCP cards of thread A list "srv" as needing sign-in and "down" as failed, one `request_mcp_server` call for "srv" and then a second one for "srv" wait at the same time, and then in this order: a sign-in of "srv" starts on the Mac; it fails with "The user denied access"; a sign-in of "srv" starts on the phone; its link becomes known; the folder's state says "srv" is connected while A's own reconnect runs; and the reconnect succeeds
- **THEN** "wait started" is reported exactly once, with "srv", when the app state already lists the wait
- **AND** the wait's state is, in this order, `needs-sign-in`, `on-mac`, `needs-sign-in` with the error "The user denied access", `starting`, `sign-in-open` with the link and its redirect address, `checking`, and then A has no wait; the id is the same each time
- **WHEN** a request waits for "down" and the server is skipped, and then another request waits for a third server that needs a sign-in without OAuth and its run is stopped
- **THEN** the wait for "down" has the state `failed` with its error and ends at the skip, and the wait for the third server has the state `failed` and ends at the stop

#### Scenario: A waiting thread has the waiting mark and its parents too

- **WHEN** an app state has a task lead T with a reviewer R, a workflow thread F with a subtask lead L, and a thread A, none with an open dialog, and R, L and A each have a wait for an MCP server
- **THEN** the sidebar model marks R, T, L, F and A as waiting and gives none of them a quick answer, and the phone badge counts T, F and A
- **AND** without the waits it marks none of them and the badge count is 0

### Requirement: A sign-in started on the phone is finished on the Mac

A sign-in started from the phone SHALL be finished with the redirect URL that the phone sends, and SHALL NOT open a browser on the Mac, for servers in `mcp.json` and for bundled servers. If a sign-in of the same server is open on the Mac, it SHALL be cancelled and SHALL have ended before the phone's starts. The redirect URL SHALL NOT be written to a log, the transcript, a notification or a push.

#### Scenario: A sign-in on the phone continues the waiting run

- **WHEN** the real desktop app, with phone access on a local relay, a stub browser and a paired test phone at the newest protocol version, has a thread with server "srv" from `mcp.json` that needs sign-in, its window hidden, and a message is sent whose model calls `request_mcp_server` for "srv", then finds and calls its `echo` tool, and then answers with its result
- **THEN** the test phone gets the thread with `needs_you` and one wait for "srv" in the state `needs_sign_in`, and the notification log holds exactly one entry for the thread, `Waiting for MCP server "srv"`
- **WHEN** the test phone sends `sign_in`, the sign-in server is set to deny, and the test opens the wait's link, takes the redirect from the answer without following it, and the test phone sends it as `finish_sign_in`
- **THEN** the wait goes back to `needs_sign_in` with an error that contains "denied access", and the notification log still holds exactly one entry for the thread
- **WHEN** the test phone sends `sign_in` again, the sign-in server is set to approve, and the test does the same with the new link
- **THEN** the wait goes away, `needs_you` ends, the same run goes on without a new user message, the server gets one tool call, and the transcript has the answer
- **AND** the stub browser was never opened, and neither redirect URL nor its `code` is in the app's output, the thread's session file or the notification log

#### Scenario: A bundled server signs in from the phone without the Mac's browser

- **WHEN** the bundled sign-in of the real driver runs against a local OAuth MCP server with a stub browser first on `PATH` and `openBrowser` false, and the test takes the redirect from the link's answer and gives it to `finishSignIn` of an `McpStatusOwner` that runs this sign-in as a phone sign-in
- **THEN** the server's state is `connected`, one token was issued and the stub browser was never opened
- **AND** the same sign-in started on the Mac opens the stub browser once

#### Scenario: A phone sign-in takes over from one on the Mac and refuses a link it cannot catch

- **WHEN** an `McpStatusOwner` has a sign-in of "srv" open that was started on the Mac, and a phone sign-in of "srv" is started
- **THEN** the Mac's sign-in is aborted, the phone's `pi mcp login` starts only after the first one ended, its `PATH` starts with a folder whose `open` links to `/usr/bin/true`, and the folder's state shows one sign-in, marked as from the phone, with no error
- **AND** a second start from the phone while it runs starts nothing
- **WHEN** a phone sign-in's link has a `redirect_uri` that is not a loopback `http:` address with a port, or the link itself is a `file:` address
- **THEN** the sign-in is cancelled, no link is given to the phone, and the server's error is "This server's sign-in works only on the Mac."

## REMOVED Requirements

### Requirement: Which tool calls name an MCP server

**Reason**: The app guessed from a call's input that the agent needs a server. A text that only mentions a server's name was held, and could be lost.
**Migration**: None. The agent asks with `request_mcp_server`.

### Requirement: A tool call that names a server needing attention waits on the card

**Reason**: Only `request_mcp_server` makes a run wait. Sign in, Skip and Stop on a waiting run are covered by "The agent can ask for a server that needs attention".
**Migration**: None. A call for a tool of a server that is not signed in gets pi's own answer, and the note tells the agent to ask for the server.
