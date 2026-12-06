# mcp-sign-in Specification

## Purpose

Lets the person using the desktop app see which MCP servers are connected and which need attention, and sign in to or out of OAuth MCP servers without a terminal, with one sign-in serving every thread and the pi CLI.

## Requirements

### Requirement: Settings shows each MCP server's live state

The system SHALL show, for each enabled MCP server of the selected folder (the global `mcp.json` plus that folder's project `mcp.json`), the state pi reports when it connects: connected with its tool count, needs sign-in, or failed with pi's error text. The state SHALL come from pi connecting to the server, not from reading the config. A "Check again" action SHALL read the state again.

#### Scenario: Connected, needs sign-in and failed servers

- **WHEN** Settings > MCP servers is opened with one server that accepts the connection, one OAuth server with no stored sign-in, and one server whose URL does not answer
- **THEN** the first row says it is connected and shows its tool count, the second says it needs sign-in and offers Sign in, and the third says it failed and shows pi's error text
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "settings shows connected, needs sign-in and failed servers"`

#### Scenario: Check again reads the state again

- **WHEN** Settings shows a server as failed because nothing answers at its URL, a server then starts answering at that URL, and Check again is clicked
- **THEN** the row shows the server as connected with its tool count, without the window losing or gaining focus
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "check again shows a server that came up as connected"`

### Requirement: The sidebar shows when MCP servers need attention

The system SHALL show a badge at the bottom of the sidebar while any enabled MCP server of the selected folder needs sign-in or failed, saying how many. Clicking the badge SHALL open Settings > MCP servers. The badge SHALL be hidden when no server needs attention. The state SHALL be read when the app starts, when the selected folder changes, when the window gains focus, and after any sign-in, sign-out or server change made in the app.

#### Scenario: Badge counts servers that need attention

- **WHEN** the app starts with one OAuth server that has no stored sign-in and one server whose URL does not answer
- **THEN** the sidebar shows a badge saying 2 MCP servers need attention, and clicking it opens Settings > MCP servers
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "sidebar badge counts servers that need attention and opens MCP settings"`

#### Scenario: No badge when every server is connected

- **WHEN** the app starts with only servers that accept the connection
- **THEN** no MCP badge is shown in the sidebar
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "sidebar badge is hidden when every server is connected"`

#### Scenario: A sign-in done outside the app shows up on focus

- **WHEN** the badge shows a server that needs sign-in, the server is then signed in with `pi mcp login` outside the app, and the app window gains focus
- **THEN** the badge disappears and Settings shows the server as connected
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "a sign-in done outside the app shows up when the window gains focus"`

### Requirement: Signing in to an MCP server from the app

The system SHALL let the person sign in to an OAuth MCP server that needs sign-in from its Settings row, by opening the authorization page in the browser and showing, while it waits, the link and a Cancel action. A completed sign-in SHALL store the credentials in `mcp-auth.json` in pi's agent directory. A failed or cancelled sign-in SHALL leave the server needing sign-in and SHALL show why.

#### Scenario: Sign in connects the server

- **WHEN** Sign in is clicked on a server that needs sign-in and the browser approves access
- **THEN** the row shows the server as connected with its tool count, the sidebar badge no longer counts it, and `mcp-auth.json` in the agent directory holds credentials for that server
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "signing in from settings connects the server and stores the credentials"`

#### Scenario: Cancel a sign-in

- **WHEN** Sign in is clicked, the browser never completes the sign-in, and Cancel is clicked while the row shows it is waiting with the authorization link
- **THEN** the row stops waiting and shows the server as needing sign-in again
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "cancelling a sign-in leaves the server needing sign-in"`

#### Scenario: Denied sign-in

- **WHEN** Sign in is clicked and the authorization server denies access
- **THEN** the row shows the server as needing sign-in and shows pi's error message
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "a denied sign-in shows the error on the server row"`

### Requirement: One sign-in serves every thread

A sign-in made in the app SHALL be used by every thread, including threads that were already open before the sign-in, without restarting the app or reloading the thread. For a server with `deferred` exposure, the first message sent after the sign-in SHALL be able to reach the server's tools.

#### Scenario: An open thread uses the new sign-in

- **WHEN** a thread is open while a server with `deferred` exposure needs sign-in, the server is then signed in from Settings, and a new message is sent in that thread whose model searches for the server's tool with `tool_search` and then calls it
- **THEN** the tool call reaches the server and the thread shows its result
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "a thread opened before sign-in calls the server tool on its next turn"`

### Requirement: Signing out of an MCP server from the app

The system SHALL let the person sign out of a connected OAuth MCP server from its Settings row. Signing out SHALL delete that server's stored credentials, and the row SHALL then show the server as needing sign-in.

#### Scenario: Sign out

- **WHEN** Sign out is clicked on a signed-in server
- **THEN** `mcp-auth.json` no longer holds tokens for that server and the row shows it as needing sign-in
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "signing out removes the credentials and the server needs sign-in again"`

### Requirement: The packaged app uses its bundled pi

The packaged app SHALL read MCP server state through the pi it ships with, without a separately installed `pi` on the PATH.

#### Scenario: Packaged app shows MCP state

- **WHEN** the packaged app starts with a PATH that has no `pi` command and an `mcp.json` holding one OAuth server with no stored sign-in
- **THEN** the sidebar badge says 1 MCP server needs attention and Settings shows that server as needing sign-in
- **Verified by:** `pnpm --dir apps/desktop run test:prod:packaged-mcp-status`
