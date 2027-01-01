# mcp-sign-in Specification

## Purpose

Lets the person using the desktop app see which MCP servers are connected and which need attention, and sign in to or out of OAuth MCP servers without a terminal, with one sign-in serving every thread and the pi CLI.

## Requirements

### Requirement: Settings shows each MCP server's live state

The system SHALL show, for each enabled MCP server of the selected folder (the global `mcp.json` plus that folder's project `mcp.json`), the state pi reports when it connects: connected with its tool count, needs sign-in, or failed with pi's error text. The state SHALL come from pi connecting to the server, not from reading the config. A "Check again" action SHALL read the state again.

#### Scenario: Connected, needs sign-in and failed servers

- **WHEN** Settings > MCP servers is opened with one server that accepts the connection, one OAuth server with no stored sign-in, and one server whose URL does not answer
- **THEN** the first row says it is connected and shows its tool count, the second says it needs sign-in and offers Sign in, and the third says it failed and shows pi's error text

#### Scenario: Check again reads the state again

- **WHEN** Settings shows a server as failed because nothing answers at its URL, a server then starts answering at that URL, and Check again is clicked
- **THEN** the row shows the server as connected with its tool count, without the window losing or gaining focus

### Requirement: The sidebar shows when MCP servers need attention

The system SHALL show a badge at the bottom of the sidebar while any enabled MCP server of the selected folder needs sign-in or failed, saying how many. Clicking the badge SHALL open Settings > MCP servers. The badge SHALL be hidden when no server needs attention. The state SHALL be read when the app starts, when the selected folder changes, when the window gains focus, and after any sign-in, sign-out or server change made in the app.

#### Scenario: Badge counts servers that need attention

- **WHEN** the app starts with one OAuth server that has no stored sign-in and one server whose URL does not answer
- **THEN** the sidebar shows a badge saying 2 MCP servers need attention, and clicking it opens Settings > MCP servers

#### Scenario: No badge when every server is connected

- **WHEN** the app starts with only servers that accept the connection
- **THEN** no MCP badge is shown in the sidebar

#### Scenario: A sign-in done outside the app shows up on focus

- **WHEN** the badge shows a server that needs sign-in, the server is then signed in with `pi mcp login` outside the app, and the app window gains focus
- **THEN** the badge disappears and Settings shows the server as connected

### Requirement: Signing in to an MCP server from the app

The system SHALL let the person sign in to an OAuth MCP server that needs sign-in from its Settings row, by opening the authorization page in the browser and showing, while it waits, the link and a Cancel action. A completed sign-in SHALL store the credentials in `mcp-auth.json` in pi's agent directory. A failed or cancelled sign-in SHALL leave the server needing sign-in and SHALL show why.

#### Scenario: Sign in connects the server

- **WHEN** Sign in is clicked on a server that needs sign-in and the browser approves access
- **THEN** the row shows the server as connected with its tool count, the sidebar badge no longer counts it, and `mcp-auth.json` in the agent directory holds credentials for that server

#### Scenario: Cancel a sign-in

- **WHEN** Sign in is clicked, the browser never completes the sign-in, and Cancel is clicked while the row shows it is waiting with the authorization link
- **THEN** the row stops waiting and shows the server as needing sign-in again

#### Scenario: Denied sign-in

- **WHEN** Sign in is clicked and the authorization server denies access
- **THEN** the row shows the server as needing sign-in and shows pi's error message

### Requirement: One sign-in serves every thread

A sign-in made in the app SHALL be used by every thread, including threads that were already open before the sign-in, without restarting the app or reloading the thread. For a server with `deferred` exposure, the first message sent after the sign-in SHALL be able to reach the server's tools.

#### Scenario: An open thread uses the new sign-in

- **WHEN** a thread is open while a server with `deferred` exposure needs sign-in, the server is then signed in from Settings, and a new message is sent in that thread whose model searches for the server's tool with `tool_search` and then calls it
- **THEN** the tool call reaches the server and the thread shows its result

### Requirement: Signing out of an MCP server from the app

The system SHALL let the person sign out of a connected OAuth MCP server from its Settings row. Signing out SHALL delete that server's stored credentials, and the row SHALL then show the server as needing sign-in.

#### Scenario: Sign out

- **WHEN** Sign out is clicked on a signed-in server
- **THEN** `mcp-auth.json` no longer holds tokens for that server and the row shows it as needing sign-in

### Requirement: The packaged app uses its bundled pi

The packaged app SHALL read MCP server state through the pi it ships with, without a separately installed `pi` on the PATH.

#### Scenario: Packaged app shows MCP state

- **WHEN** the packaged app starts with a PATH that has no `pi` command and an `mcp.json` holding one OAuth server with no stored sign-in
- **THEN** the sidebar badge says 1 MCP server needs attention and Settings shows that server as needing sign-in

### Requirement: pi's MCP warning becomes a card in the thread

When pi reports in a thread that MCP servers need attention, the system SHALL show an MCP card in that thread's transcript instead of a toast. The card SHALL list each server pi named: a server that needs sign-in with a Sign in action, a failed server with pi's error and a Check again action, and every server with a Skip action.

#### Scenario: Warning shows as a card, not a toast

- **WHEN** a thread starts in a folder whose `mcp.json` has one OAuth server with no stored sign-in and one server whose URL does not answer
- **THEN** the thread's transcript shows an MCP card with a row for each server, the first offering Sign in and Skip, the second showing pi's error with Check again and Skip, and no "MCP servers need attention" toast is shown

#### Scenario: No card when every server is connected

- **WHEN** a thread starts in a folder whose `mcp.json` has only servers that accept the connection
- **THEN** no MCP card is shown in the transcript and the composer sends normally

### Requirement: Config problems are shown on the card

Lines pi reports about the MCP config SHALL be shown on the MCP card as text, without actions.

#### Scenario: Config problems are listed on the card

- **WHEN** a thread starts in a folder whose `mcp.json` has an invalid server entry and one server whose URL does not answer
- **THEN** the MCP card shows pi's config error line as text with no actions, and a row for the failed server

### Requirement: The card keeps its place when the transcript is reloaded

When the thread's transcript is read again from pi's session file, the MCP card SHALL keep the same rows and states. An open card SHALL still be the last item of the transcript, and a resolved card SHALL still follow the same transcript item as before.

#### Scenario: The card survives a transcript reload

- **WHEN** a thread shows an open MCP card, its session file is then changed outside the app, and the window gains focus so the transcript is read again from the session file
- **THEN** the MCP card is still shown, as the last item of the transcript, with the same rows and states

### Requirement: Signing in from the card

The system SHALL sign in to a server from its card row the same way Settings does, storing the credentials where pi stores all MCP sign-ins. While the sign-in waits for the browser, the row SHALL show that it is waiting, the sign-in link and a Cancel action. A failed or cancelled sign-in SHALL leave the row open and show why. A completed sign-in SHALL mark the row connected, and the thread's next turn SHALL be able to use the server's tools.

#### Scenario: Sign in from the card unblocks the thread

- **WHEN** Sign in is clicked on the card row of a server that needs sign-in, the browser approves access, and a message asking for the server's tool is then sent
- **THEN** the row shows the server as connected, the card shows it is resolved, the message is sent, and the model's call to the server's tool reaches the server and its result appears in the transcript

#### Scenario: A denied sign-in keeps the thread blocked

- **WHEN** Sign in is clicked on a card row and the server's authorization page denies access
- **THEN** the row shows pi's sign-in error, still offers Sign in and Skip, and the card is not resolved

#### Scenario: Cancel a sign-in from the card

- **WHEN** Sign in is clicked on a card row, the browser never completes the sign-in, and Cancel is clicked while the row shows it is waiting with the sign-in link
- **THEN** the row stops waiting, offers Sign in and Skip again, shows no error, and the card is not resolved

### Requirement: Check again reconnects a failed server in the thread

Check again on a failed server's row SHALL make the thread's own pi session connect to the server again. If it connects, the row SHALL show it as connected and the thread's next turn SHALL be able to use the server's tools. If it fails, the row SHALL stay failed with pi's new error.

#### Scenario: Check again after the server came up

- **WHEN** a card row shows a server as failed because nothing answered at its URL, the server then starts answering at that URL, Check again is clicked, and a message asking for the server's tool is then sent
- **THEN** the row shows the server as connected, the message is sent, and the model's call to the server's tool reaches the server and its result appears in the transcript

#### Scenario: Check again while the server is still down

- **WHEN** a card row shows a server as failed and Check again is clicked while nothing answers at its URL
- **THEN** the row still shows the server as failed with pi's error and still offers Check again and Skip

### Requirement: Resolving a server in one thread resolves it in every thread

When a server on a card is signed in or reconnected from any thread, the system SHALL resolve that server's row on the cards of every other thread that lists it and whose session uses the same server, without any action in those threads. Skip SHALL resolve the row only in the thread where it was clicked.

#### Scenario: Sign in from one thread resolves the other thread

- **WHEN** two threads in the same folder each show an MCP card listing the same server that needs sign-in, and Sign in is clicked on the first thread's card and the browser approves access
- **THEN** the second thread's card shows that server as connected without any action in the second thread, and a message sent from the second thread's composer is sent and its turn can use the server's tool

#### Scenario: Check again in one thread reconnects the other thread

- **WHEN** two threads in the same folder each show an MCP card listing the same failed server, the server then starts answering, and Check again is clicked on the first thread's card
- **THEN** the second thread's card shows that server as connected without any action in the second thread, and a message sent from the second thread's composer is sent and its turn can use the server's tool

#### Scenario: Skip applies to one thread only

- **WHEN** two threads in the same folder each show an MCP card listing the same server that needs sign-in, and Skip is clicked on the first thread's card
- **THEN** the first thread's card shows the server as skipped and is resolved, while the second thread's card still offers Sign in and Skip for the server and is not resolved

### Requirement: An open MCP card follows the last transcript item

While the MCP card in a thread has a row that is neither connected nor skipped, the system SHALL show the card after the last item of the thread's transcript, also when new items are added to the transcript after the card was created. When every row on the card is connected or skipped, the card SHALL stay after the item that was the last transcript item when that happened, and SHALL NOT move when later items are added.

#### Scenario: Placement rule for open and resolved cards

- **WHEN** a thread's card is created while the transcript has items m1 and m2, items m3 and m4 are then added, the card's last open row is then skipped, and item m5 is then added
- **THEN** the card is placed after m2 at first, after m4 once m3 and m4 are added, and still after m4 once m5 is added

#### Scenario: An open card stays at the bottom of the thread

- **WHEN** a thread with earlier messages shows an MCP card with a server that needs sign-in, and a new message is then added to the thread's session file and the window gains focus
- **THEN** the transcript lists the earlier messages, then the new message, then the MCP card, and the card is inside the visible part of the transcript

#### Scenario: A resolved card stops moving

- **WHEN** a thread shows an open MCP card after its last message, Skip is clicked on the card's only row, and a new message is then added to the thread's session file and the window gains focus
- **THEN** the transcript lists the MCP card, showing the server as skipped, before the new message

### Requirement: A failed part of the MCP state read hides no other server

The system SHALL read a folder's MCP state in two parts, the `mcp.json` servers and the bundled servers, and SHALL list the servers of each part that worked when the other part fails. A bundled server whose own state cannot be read SHALL be listed as failed with that error. The read error SHALL still be reported with the folder's state. Sign in on a thread's MCP card SHALL then start the sign-in for any server the card lists that the folder's state lists.

#### Scenario: Sign in on the card works while another bundled server cannot be read

- **WHEN** a thread's MCP card lists a bundled OAuth server that needs sign-in, the app's MCP hub is stopped and held down, the folder's MCP state is read again so the status read of a bundled local server that runs through the hub fails, and Sign in is clicked on the OAuth server's row and the browser approves access
- **THEN** the folder's state still lists the OAuth server and lists the local server as failed with the hub's error, and the card row shows the OAuth server as connected without the error `pi has not listed MCP server`

#### Scenario: A failed mcp.json read keeps the bundled servers

- **WHEN** the folder has a bundled server and an `mcp.json` server, and `pi mcp list --json` exits with an error and prints no list
- **THEN** the folder's state lists the bundled server and reports pi's last error line as the read error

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

### Requirement: Sending is not blocked by the MCP card, and the agent gets the server list

The system SHALL send a message typed in a thread's composer, or sent from a paired phone, while the thread's MCP card has an open row, as it does without a card. The composer SHALL show no MCP notice, and the card SHALL keep its rows, actions and badge count. The run's first model request SHALL declare `request_mcp_server` and hold the server list after the user's message. Tool results SHALL not carry that list.

#### Scenario: A message sends while the card is open and the model gets the server list

- **WHEN** a thread shows an MCP card with `mcp.json` server "oauth", described "OAuth test server.", that needs sign-in, and server "down" that failed to connect, and a message is typed and sent with Enter whose model calls `tool_search` with the query "model prices" and then answers
- **THEN** the composer shows no `composer-mcp-blocked` notice, the send button is enabled and has no `title` attribute, Enter sends the message (it is in the transcript and the composer is empty), the model's first request declares `request_mcp_server` and `tool_search` and has, after the typed message, a message that lists "oauth" as needing sign-in with "OAuth test server." and "down" as failed to connect and names `request_mcp_server`, the `tool_search` result the model gets does not contain "needs sign-in", the model's next request declares `request_mcp_server`, the transcript does not show `request_mcp_server`, the run finishes with the model's answer without waiting, the card's header says "Not needed yet", the card still offers Sign in and Skip for "oauth" and Check again and Skip for "down" and shows no waiting note, and the sidebar badge says 2 MCP servers need attention

#### Scenario: A message from the phone sends while the card is open

- **WHEN** a thread shows an MCP card with an `mcp.json` OAuth server that needs sign-in, and a paired phone sends a message to that thread
- **THEN** the phone's command result is ok, the thread shows the model's reply, and the card still offers Sign in and Skip for the server

### Requirement: The agent is told which servers need attention

`request_mcp_server` SHALL always be declared, with a fixed description. At the start of a run, when the thread's open rows differ from the last note on the session's branch, the system SHALL add a hidden note of type `pi-gui.mcp-attention`. The note lists each open server with its state and description, or says `No MCP server in this thread needs the user now.` once the list became empty. The system prompt and the tool list SHALL not change with the list.

#### Scenario: The list names only the thread's open rows

- **WHEN** a thread's card has row "oauth" that needs sign-in, row "down" that failed, and row "gone" that was skipped, the folder's descriptions give "oauth" a two-line description and "down" none, the thread's list is asked for, then every row is skipped and the list is asked for again, and a thread with no card asks for its list
- **THEN** the first list names "oauth (needs sign-in)" with only the first line of its description, "down (failed to connect)" with no description, not "gone", and names `request_mcp_server`; the second list and the list of the thread with no card are undefined

#### Scenario: The request tool is always declared and a note follows changes of the list

- **WHEN** the driver's MCP attention extension is loaded, and runs start in order while main gives: no list on an empty branch; list "LIST A"; "LIST A" again; "LIST B"; no list; no list again; and an error; and then `request_mcp_server` is called for "srv"; and, separately, a real pi session with the extension and the `codemode` tool sends one prompt to a local model endpoint, once with `codemode.mode` `on` and once with `only`, while main gives a list
- **THEN** `request_mcp_server` is registered with `exposure: "model-only"` and without `defaultActive: false`, its description names `pi-gui.mcp-attention`, and the extension has no `tool_result` handler; the runs add, in order: nothing; a note "LIST A"; nothing; a note "LIST B"; a note `No MCP server in this thread needs the user now.`; nothing; nothing; each note has type `pi-gui.mcp-attention` and `display: false`; the request returns main's answer for "srv"; and in both codemode modes the model request declares `request_mcp_server` and holds the list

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
