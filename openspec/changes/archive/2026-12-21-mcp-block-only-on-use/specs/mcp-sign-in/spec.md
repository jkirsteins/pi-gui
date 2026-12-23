## ADDED Requirements

### Requirement: A failed part of the MCP state read hides no other server

The system SHALL read a folder's MCP state in two parts, the `mcp.json` servers and the bundled servers, and SHALL list the servers of each part that worked when the other part fails. A bundled server whose own state cannot be read SHALL be listed as failed with that error. The read error SHALL still be reported with the folder's state. Sign in on a thread's MCP card SHALL then start the sign-in for any server the card lists that the folder's state lists.

#### Scenario: Sign in on the card works while another bundled server cannot be read

- **WHEN** a thread's MCP card lists a bundled OAuth server that needs sign-in, the app's MCP hub is stopped and held down, the folder's MCP state is read again so the status read of a bundled local server that runs through the hub fails, and Sign in is clicked on the OAuth server's row and the browser approves access
- **THEN** the folder's state still lists the OAuth server and lists the local server as failed with the hub's error, and the card row shows the OAuth server as connected without the error `pi has not listed MCP server`
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "sign in on a bundled server's card works while another bundled server cannot be read"`

#### Scenario: A failed mcp.json read keeps the bundled servers

- **WHEN** the folder has a bundled server and an `mcp.json` server, and `pi mcp list --json` exits with an error and prints no list
- **THEN** the folder's state lists the bundled server and reports pi's last error line as the read error
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-status-owner.spec.ts -g "a failed mcp.json read keeps the bundled servers listed with the error"`

### Requirement: The MCP card does not block sending

The system SHALL send a message typed in a thread's composer, or sent from a paired phone, while the thread's MCP card has an open row, as it does without a card. The composer SHALL show no MCP notice and Send SHALL stay enabled. The card SHALL keep its rows and actions, with the header "Not needed yet" while no call waits, and the sidebar badge SHALL keep counting. A tool call that names no server with an open row SHALL run without waiting.

#### Scenario: A message sends while the card is open and a topic search gets the hint

- **WHEN** a thread shows an MCP card with `mcp.json` server "oauth", described "OAuth test server.", that needs sign-in, and server "down" that failed to connect, and a message is typed and sent with Enter whose model calls `tool_search` with the query "model prices" and then answers
- **THEN** the composer shows no `composer-mcp-blocked` notice, the send button is enabled and has no `title` attribute, Enter sends the message (it is in the transcript and the composer is empty), the model's first request does not declare `request_mcp_server`, the `tool_search` result the model gets lists "oauth" as needing sign-in with "OAuth test server." and "down" as failed to connect and names `request_mcp_server`, the model's next request declares `request_mcp_server`, the run finishes with the model's answer without waiting, the card's header says "Not needed yet", the card still offers Sign in and Skip for "oauth" and Check again and Skip for "down" and shows no waiting note, and the sidebar badge says 2 MCP servers need attention
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "the composer sends while the card has an open row and a topic search gets the hint"`

#### Scenario: A message from the phone sends while the card is open

- **WHEN** a thread shows an MCP card with an `mcp.json` OAuth server that needs sign-in, and a paired phone sends a message to that thread
- **THEN** the phone's command result is ok, the thread shows the model's reply, and the card still offers Sign in and Skip for the server
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone message is sent while the thread's MCP card has an open row"`

### Requirement: A search tells the agent which servers need attention

A tool search of the agent (`tool_search`, or a searching `codemode` script) SHALL get a hint added to its result while the thread's card has open rows. The hint SHALL list each open server with its state and description, and name `request_mcp_server`. That tool SHALL then be declared until the run ends or no open row is left. With no open row there SHALL be no hint and no such tool.

#### Scenario: The hint lists only the thread's open rows

- **WHEN** a thread's card has row "oauth" that needs sign-in, row "down" that failed, and row "gone" that was skipped, the folder's descriptions give "oauth" a two-line description and "down" none, the thread's hint is asked for, then every row is skipped and the hint is asked for again, and a thread with no card asks for its hint
- **THEN** the first hint lists "oauth (needs sign-in)" with only the first line of its description, "down (failed to connect)" with no description, not "gone", and names `request_mcp_server`; the second hint and the hint of the thread with no card are undefined
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts -g "a thread's hint lists only its open rows with their descriptions"`

#### Scenario: No hint and no request tool while no server needs attention

- **WHEN** the driver's MCP attention extension handles, in order: a `tool_search` result while main gives no hint; a `tool_search` result while main gives a hint; the start of a new run; a `codemode` result whose script calls `searchTools` while main gives a hint; a `codemode` result whose script only calls `tools.read` while main gives a hint; and `request_mcp_server` while main says no open row is left
- **THEN** the first result is left unchanged and `request_mcp_server` is not active; the second result ends with the hint and `request_mcp_server` is active; it is not active once the new run starts; the `searchTools` script's result ends with the hint and `request_mcp_server` is active again; the `tools.read` script's result is left unchanged; and `request_mcp_server` is not active after the request returns
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "the hint and the request tool appear only while a server needs attention" packages/pi-sdk-driver/test/mcp-attention.test.mts`

### Requirement: The agent can ask for a server that needs attention

`request_mcp_server` with the name of a server whose row on the thread's card is open SHALL wait through the same hold as a call that names the server, so Sign in, Check again, Skip and Stop settle it the same way. When the server is reconnected in the thread, its result SHALL say the server is connected and that the agent can search for its tools again. When the row is skipped, its result SHALL contain `MCP server "<name>" is not available in this thread`.

#### Scenario: The request tool waits and Sign in continues the run

- **WHEN** a thread's card lists bundled server "srv" with `deferred` exposure as needing sign-in, a message is sent whose model calls `tool_search` with the query "model prices", then calls `request_mcp_server` with `{ "server": "srv" }`, then calls `tool_search` with the query "echo", calls the found tool, and answers with its result, and Sign in is clicked on the row while the request waits and the browser approves access
- **THEN** while the request waits the row shows the agent is waiting and the model gets no further request for 3 seconds; after the sign-in the request's result says "srv" is connected, the same run goes on without a new user message, the server receives one `echo` call, and the thread shows the answer with the server's result
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-use-hold -g "request_mcp_server waits on the card and sign in continues the run"`

#### Scenario: Skip answers the request tool

- **WHEN** `request_mcp_server` waits on the card for server "srv" as in the scenario above, and Skip is clicked on the row
- **THEN** the request's result contains `MCP server "srv" is not available in this thread`, the run finishes with the model's answer, the server receives no tool call, and the row shows the server as skipped
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-use-hold -g "skip answers request_mcp_server with the server unavailable"`

#### Scenario: Check again answers the request tool for a failed server

- **WHEN** a thread's card lists bundled server "down" as failed because nothing answers at its URL, a message is sent whose model calls `tool_search` with the query "model prices", then calls `request_mcp_server` with `{ "server": "down" }`, then calls `tool_search` with the query "echo", calls the found tool, and answers with its result, a server then starts answering at that URL while the request waits, and Check again is clicked on the row
- **THEN** the request's result says "down" is connected, the same run goes on without a new user message, the server receives one `echo` call, and the thread shows the answer with the server's result
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-use-hold -g "check again answers request_mcp_server for a failed server"`

### Requirement: Which tool calls name an MCP server

A tool call SHALL name an MCP server when its tool name starts with `mcp__<namespace>__`, or when a word of its input contains `<namespace>`. The namespace is the server name with every `-` replaced by `_`, compared without case. A word is a run of letters, digits and `_` in the input after every `-` is replaced by `_`.

#### Scenario: Which calls name a server

- **WHEN** the rule is asked about server "chrome-devtools" for a `tool_search` call with query "chrome-devtools new page", a `codemode` call whose script calls `tools.mcp__chrome_devtools__new_page`, a `codemode` call whose script calls `describeNamespace("Chrome_DevTools")`, a direct call of `mcp__chrome_devtools__take_snapshot` with empty input, a `tool_search` call with query "read files", and a `bash` call with command `ls`
- **THEN** the first four name the server and the last two do not
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-use.spec.ts -g "a call names a server by its tool name or a word of its input"`

### Requirement: A tool call that names a server needing attention waits on the card

A tool call of the agent that names a server whose row on the thread's MCP card is open SHALL wait before it runs, and the row and the card SHALL show that the agent is waiting. It SHALL run once each server it names was reconnected in the thread by a sign-in or a Check again. When a server it names is skipped, it SHALL NOT run, and the agent SHALL get a tool result saying that server is not available in this thread. Stop SHALL end the run.

#### Scenario: Sign in continues the waiting run

- **WHEN** a thread's card lists bundled server "srv" with `deferred` exposure as needing sign-in, a message is sent whose model calls `tool_search` with query "srv echo", calls the found tool, and then answers with its result, and Sign in is clicked on the row while the call waits and the browser approves access
- **THEN** while the call waits the row shows the waiting note, the card's header says "Waiting for you", and the model gets no further request for 3 seconds; after the sign-in the same run goes on without a new user message, the server receives one `echo` call, the thread shows the answer with the server's result, and the row no longer shows the waiting note
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-use-hold -g "a call that names a server needing sign-in waits on the card and sign in continues the run"`

#### Scenario: Skip tells the agent the server is not available

- **WHEN** a call of the agent waits on the card for server "srv" as in the scenario above, and Skip is clicked on the row
- **THEN** the call does not run, the model gets a tool result that contains `MCP server "srv" is not available in this thread`, the run finishes with the model's answer, the server receives no tool call, and the row shows the server as skipped
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-use-hold -g "skip on a waiting call tells the agent the server is unavailable"`

#### Scenario: Stop ends a waiting run

- **WHEN** a call of the agent waits on the card for server "srv", and the composer's Stop run button is clicked
- **THEN** the thread is no longer running, the model gets no further request for 3 seconds, the server receives no tool call, and the row shows no waiting note and still offers Sign in and Skip
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-use-hold -g "stop ends a run that waits on the card"`

## MODIFIED Requirements

### Requirement: Signing in from the card

The system SHALL sign in to a server from its card row the same way Settings does, storing the credentials where pi stores all MCP sign-ins. While the sign-in waits for the browser, the row SHALL show that it is waiting, the sign-in link and a Cancel action. A failed or cancelled sign-in SHALL leave the row open and show why. A completed sign-in SHALL mark the row connected, and the thread's next turn SHALL be able to use the server's tools.

#### Scenario: Sign in from the card unblocks the thread

- **WHEN** Sign in is clicked on the card row of a server that needs sign-in, the browser approves access, and a message asking for the server's tool is then sent
- **THEN** the row shows the server as connected, the card shows it is resolved, the message is sent, and the model's call to the server's tool reaches the server and its result appears in the transcript
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "signing in from the card connects the server and the next turn uses it"`

#### Scenario: A denied sign-in keeps the thread blocked

- **WHEN** Sign in is clicked on a card row and the server's authorization page denies access
- **THEN** the row shows pi's sign-in error, still offers Sign in and Skip, and the card is not resolved
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "a denied sign-in from the card keeps the row open"`

#### Scenario: Cancel a sign-in from the card

- **WHEN** Sign in is clicked on a card row, the browser never completes the sign-in, and Cancel is clicked while the row shows it is waiting with the sign-in link
- **THEN** the row stops waiting, offers Sign in and Skip again, shows no error, and the card is not resolved
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "cancelling a sign-in from the card keeps the row open"`

### Requirement: Check again reconnects a failed server in the thread

Check again on a failed server's row SHALL make the thread's own pi session connect to the server again. If it connects, the row SHALL show it as connected and the thread's next turn SHALL be able to use the server's tools. If it fails, the row SHALL stay failed with pi's new error.

#### Scenario: Check again after the server came up

- **WHEN** a card row shows a server as failed because nothing answered at its URL, the server then starts answering at that URL, Check again is clicked, and a message asking for the server's tool is then sent
- **THEN** the row shows the server as connected, the message is sent, and the model's call to the server's tool reaches the server and its result appears in the transcript
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "check again reconnects a server that came up and the next turn uses it"`

#### Scenario: Check again while the server is still down

- **WHEN** a card row shows a server as failed and Check again is clicked while nothing answers at its URL
- **THEN** the row still shows the server as failed with pi's error and still offers Check again and Skip
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "check again on a server that is still down keeps the row failed"`

### Requirement: Resolving a server in one thread resolves it in every thread

When a server on a card is signed in or reconnected from any thread, the system SHALL resolve that server's row on the cards of every other thread that lists it and whose session uses the same server, without any action in those threads. Skip SHALL resolve the row only in the thread where it was clicked.

#### Scenario: Sign in from one thread resolves the other thread

- **WHEN** two threads in the same folder each show an MCP card listing the same server that needs sign-in, and Sign in is clicked on the first thread's card and the browser approves access
- **THEN** the second thread's card shows that server as connected without any action in the second thread, and a message sent from the second thread's composer is sent and its turn can use the server's tool
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "sign in from one thread resolves the same server in another thread"`

#### Scenario: Check again in one thread reconnects the other thread

- **WHEN** two threads in the same folder each show an MCP card listing the same failed server, the server then starts answering, and Check again is clicked on the first thread's card
- **THEN** the second thread's card shows that server as connected without any action in the second thread, and a message sent from the second thread's composer is sent and its turn can use the server's tool
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "check again in one thread reconnects the same server in another thread"`

#### Scenario: Skip applies to one thread only

- **WHEN** two threads in the same folder each show an MCP card listing the same server that needs sign-in, and Skip is clicked on the first thread's card
- **THEN** the first thread's card shows the server as skipped and is resolved, while the second thread's card still offers Sign in and Skip for the server and is not resolved
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "skip resolves the server only in the thread where it was clicked"`

## REMOVED Requirements

### Requirement: An open MCP card blocks the composer

**Reason**: The user decided that sending is never blocked up front because a server needs sign-in or failed. A server only holds a thread when the agent's tool call names it.

**Migration**: See "The MCP card does not block sending" and "A tool call that names a server needing attention waits on the card".

### Requirement: The composer explains an MCP block

**Reason**: The composer no longer blocks sending because of the card, so there is no block to explain. The card and the sidebar badge stay as the notices.

**Migration**: The card's waiting note (see "A tool call that names a server needing attention waits on the card") shows when the agent waits on a server.
