## ADDED Requirements

### Requirement: Sending is not blocked by the MCP card, and the agent gets the server list

The system SHALL send a message typed in a thread's composer, or sent from a paired phone, while the thread's MCP card has an open row, as it does without a card. The composer SHALL show no MCP notice, and the card SHALL keep its rows, actions and badge count. The run's first model request SHALL declare `request_mcp_server` and hold the server list after the user's message. Tool results SHALL not carry that list.

#### Scenario: A message sends while the card is open and the model gets the server list

- **WHEN** a thread shows an MCP card with `mcp.json` server "oauth", described "OAuth test server.", that needs sign-in, and server "down" that failed to connect, and a message is typed and sent with Enter whose model calls `tool_search` with the query "model prices" and then answers
- **THEN** the composer shows no `composer-mcp-blocked` notice, the send button is enabled and has no `title` attribute, Enter sends the message (it is in the transcript and the composer is empty), the model's first request declares `request_mcp_server` and `tool_search` and has, after the typed message, a message that lists "oauth" as needing sign-in with "OAuth test server." and "down" as failed to connect and names `request_mcp_server`, the `tool_search` result the model gets does not contain "needs sign-in", the model's next request declares `request_mcp_server`, the transcript does not show `request_mcp_server`, the run finishes with the model's answer without waiting, the card's header says "Not needed yet", the card still offers Sign in and Skip for "oauth" and Check again and Skip for "down" and shows no waiting note, and the sidebar badge says 2 MCP servers need attention
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "the composer sends while the card has an open row and the model gets the server list"`

#### Scenario: A message from the phone sends while the card is open

- **WHEN** a thread shows an MCP card with an `mcp.json` OAuth server that needs sign-in, and a paired phone sends a message to that thread
- **THEN** the phone's command result is ok, the thread shows the model's reply, and the card still offers Sign in and Skip for the server
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone message is sent while the thread's MCP card has an open row"`

### Requirement: The agent is told which servers need attention

`request_mcp_server` SHALL always be declared, with a fixed description. At the start of a run, when the thread's open rows differ from the last note on the session's branch, the system SHALL add a hidden note of type `pi-gui.mcp-attention`. The note lists each open server with its state and description, or says `No MCP server in this thread needs the user now.` once the list became empty. The system prompt and the tool list SHALL not change with the list.

#### Scenario: The list names only the thread's open rows

- **WHEN** a thread's card has row "oauth" that needs sign-in, row "down" that failed, and row "gone" that was skipped, the folder's descriptions give "oauth" a two-line description and "down" none, the thread's list is asked for, then every row is skipped and the list is asked for again, and a thread with no card asks for its list
- **THEN** the first list names "oauth (needs sign-in)" with only the first line of its description, "down (failed to connect)" with no description, not "gone", and names `request_mcp_server`; the second list and the list of the thread with no card are undefined
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts -g "a thread's hint lists only its open rows with their descriptions"`

#### Scenario: The request tool is always declared and a note follows changes of the list

- **WHEN** the driver's MCP attention extension is loaded, and runs start in order while main gives: no list on an empty branch; list "LIST A"; "LIST A" again; "LIST B"; no list; no list again; and an error; and then `request_mcp_server` is called for "srv"; and, separately, a real pi session with the extension and the `codemode` tool sends one prompt to a local model endpoint, once with `codemode.mode` `on` and once with `only`, while main gives a list
- **THEN** `request_mcp_server` is registered with `exposure: "model-only"` and without `defaultActive: false`, its description names `pi-gui.mcp-attention`, and the extension has no `tool_result` handler; the runs add, in order: nothing; a note "LIST A"; nothing; a note "LIST B"; a note `No MCP server in this thread needs the user now.`; nothing; nothing; each note has type `pi-gui.mcp-attention` and `display: false`; the request returns main's answer for "srv"; and in both codemode modes the model request declares `request_mcp_server` and holds the list
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "request_mcp_server is always declared and a note tells the agent when the servers that need the user change" packages/pi-sdk-driver/test/mcp-attention.test.mts && node --test --test-name-pattern "a pi session declares request_mcp_server to the model in codemode mode on and only" packages/pi-sdk-driver/test/mcp-attention.test.mts`

## MODIFIED Requirements

### Requirement: The agent can ask for a server that needs attention

`request_mcp_server` with the name of a server whose row on the thread's card is open SHALL wait through the same hold as a call that names the server, so Sign in, Check again, Skip and Stop settle it the same way, and its result SHALL say how it settled. For a server with no open row, or an unknown name, it SHALL answer at once with that fact and the current list of servers that need the user.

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

#### Scenario: A request for a server with no open row or an unknown name answers at once

- **WHEN** a thread's card has row "oauth" that needs sign-in, the folder also has connected server "works", and `request_mcp_server` is called in that thread for "works" and for "nope", and in a thread with no card for "works"; a thread's card has row "gone" that was skipped and row "oauth" that needs sign-in, and `request_mcp_server` is called for "gone"; and, with the app's MCP status owner whose first read of the folder's servers has not finished, `request_mcp_server` is called for "works" and for "nope" before and after that read lists "works" as connected
- **THEN** each call returns at once; the result for "works" starts with `MCP server "works" does not need sign-in or a reconnect in this thread.` and then lists "oauth (needs sign-in)" and names `request_mcp_server`; the result for the unknown name "nope" is exactly the result for "works" with "nope" in place of "works", and neither result contains the word "connected" or says the thread has no server of that name; the result in the thread with no card is `MCP server "works" does not need sign-in or a reconnect in this thread.`, an empty line, and `No MCP server in this thread needs the user now.`; the result for "gone" contains `MCP server "gone" is not available in this thread` and lists "oauth (needs sign-in)"; and before and after the read, the results for "works" and for "nope" are each `MCP server "<name>" does not need sign-in or a reconnect in this thread.`, an empty line, and `No MCP server in this thread needs the user now.`, so a name the folder has and an unknown name get the same answer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts -g "request_mcp_server for a server with no open row or an unknown name answers at once with the current list" && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts -g "request_mcp_server for a skipped server says it is not available and gives the current list" && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts -g "request_mcp_server gives the same answer before and after the folder's server list is read"`

## REMOVED Requirements

### Requirement: The MCP card does not block sending

**Reason**: Replaced by "Sending is not blocked by the MCP card, and the agent gets the server list". The agent gets the list as a note at the start of the run, not in a search result, and `request_mcp_server` is always declared.

**Migration**: None. Sending behaves the same.

### Requirement: A search tells the agent which servers need attention

**Reason**: Replaced by "The agent is told which servers need attention". The user chose a note in the conversation and an always declared `request_mcp_server` over a hint added to search results: detecting a searching `codemode` script from its source was not reliable on pi 1.12.

**Migration**: None.
