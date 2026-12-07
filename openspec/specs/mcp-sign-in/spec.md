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

### Requirement: pi's MCP warning becomes a card in the thread

When pi reports in a thread that MCP servers need attention, the system SHALL show an MCP card in that thread's transcript instead of a toast. The card SHALL list each server pi named: a server that needs sign-in with a Sign in action, a failed server with pi's error and a Check again action, and every server with a Skip action.

#### Scenario: Warning shows as a card, not a toast

- **WHEN** a thread starts in a folder whose `mcp.json` has one OAuth server with no stored sign-in and one server whose URL does not answer
- **THEN** the thread's transcript shows an MCP card with a row for each server, the first offering Sign in and Skip, the second showing pi's error with Check again and Skip, and no "MCP servers need attention" toast is shown
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "warning shows as a card in the transcript and not as a toast"`

#### Scenario: No card when every server is connected

- **WHEN** a thread starts in a folder whose `mcp.json` has only servers that accept the connection
- **THEN** no MCP card is shown in the transcript and the composer sends normally
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "no card when every server is connected"`

### Requirement: Config problems are shown on the card

Lines pi reports about the MCP config SHALL be shown on the MCP card as text, without actions.

#### Scenario: Config problems are listed on the card

- **WHEN** a thread starts in a folder whose `mcp.json` has an invalid server entry and one server whose URL does not answer
- **THEN** the MCP card shows pi's config error line as text with no actions, and a row for the failed server
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "config errors are listed on the card as text"`

### Requirement: The card keeps its place when the transcript is reloaded

When the thread's transcript is read again from pi's session file, the MCP card SHALL keep the same rows and states. An open card SHALL still be the last item of the transcript, and a resolved card SHALL still follow the same transcript item as before.

#### Scenario: The card survives a transcript reload

- **WHEN** a thread shows an open MCP card, its session file is then changed outside the app, and the window gains focus so the transcript is read again from the session file
- **THEN** the MCP card is still shown, as the last item of the transcript, with the same rows and states
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "card keeps its place after the transcript is reloaded"`

### Requirement: An open MCP card blocks the composer

While the MCP card in a thread has a row that is neither connected nor skipped, the system SHALL refuse to send a message typed in that thread's composer and SHALL show why next to the composer. When every row is resolved, the composer SHALL send normally.

#### Scenario: Composer cannot send while the card is open

- **WHEN** a thread shows an MCP card with a server that needs sign-in, and a message is typed in the composer and Enter is pressed and the send button is clicked
- **THEN** no user message is added to the transcript, the model receives no request, the composer keeps the typed text, the composer's notice says the server must be signed in or skipped, and a send that reaches main directly is refused with a message that names MCP servers and does not say "above"
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "composer cannot send while the card has an open row"`

### Requirement: Signing in from the card

The system SHALL sign in to a server from its card row the same way Settings does, storing the credentials where pi stores all MCP sign-ins. While the sign-in waits for the browser, the row SHALL show that it is waiting, the sign-in link and a Cancel action. A failed or cancelled sign-in SHALL leave the row unresolved and show why. A completed sign-in SHALL mark the row connected, and the thread's next turn SHALL be able to use the server's tools.

#### Scenario: Sign in from the card unblocks the thread

- **WHEN** Sign in is clicked on the card row of a server that needs sign-in, the browser approves access, and a message asking for the server's tool is then sent
- **THEN** the row shows the server as connected, the card shows it is resolved, the message is sent, and the model's call to the server's tool reaches the server and its result appears in the transcript
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "signing in from the card unblocks the thread and the next turn uses the server"`

#### Scenario: A denied sign-in keeps the thread blocked

- **WHEN** Sign in is clicked on a card row and the server's authorization page denies access
- **THEN** the row shows pi's sign-in error, still offers Sign in and Skip, and the composer still cannot send
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "a denied sign-in from the card keeps the thread blocked"`

#### Scenario: Cancel a sign-in from the card

- **WHEN** Sign in is clicked on a card row, the browser never completes the sign-in, and Cancel is clicked while the row shows it is waiting with the sign-in link
- **THEN** the row stops waiting, offers Sign in and Skip again, shows no error, and the composer still cannot send
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "cancelling a sign-in from the card keeps the thread blocked"`

### Requirement: Check again reconnects a failed server in the thread

Check again on a failed server's row SHALL make the thread's own pi session connect to the server again. If it connects, the row SHALL show it as connected and the thread's next turn SHALL be able to use the server's tools. If it fails, the row SHALL stay failed with pi's new error and the composer SHALL stay blocked.

#### Scenario: Check again after the server came up

- **WHEN** a card row shows a server as failed because nothing answered at its URL, the server then starts answering at that URL, Check again is clicked, and a message asking for the server's tool is then sent
- **THEN** the row shows the server as connected, the message is sent, and the model's call to the server's tool reaches the server and its result appears in the transcript
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "check again reconnects a server that came up and the next turn uses it"`

#### Scenario: Check again while the server is still down

- **WHEN** a card row shows a server as failed and Check again is clicked while nothing answers at its URL
- **THEN** the row still shows the server as failed with pi's error, and the composer still cannot send
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "check again on a server that is still down keeps the row failed"`

### Requirement: Resolving a server in one thread resolves it in every thread

When a server on a card is signed in or reconnected from any thread, the system SHALL resolve that server's row on the cards of every other thread that lists it and whose session uses the same server, without any action in those threads. A thread whose card then has no open row SHALL be able to send. Skip SHALL resolve the row only in the thread where it was clicked.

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
- **THEN** the first thread's card shows the server as skipped and its composer sends, while the second thread's card still offers Sign in and Skip for the server and its composer still cannot send
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "skip resolves the server only in the thread where it was clicked"`

### Requirement: An open MCP card follows the last transcript item

While the MCP card in a thread has a row that is neither connected nor skipped, the system SHALL show the card after the last item of the thread's transcript, also when new items are added to the transcript after the card was created. When every row on the card is connected or skipped, the card SHALL stay after the item that was the last transcript item when that happened, and SHALL NOT move when later items are added.

#### Scenario: Placement rule for open and resolved cards

- **WHEN** a thread's card is created while the transcript has items m1 and m2, items m3 and m4 are then added, the card's last open row is then skipped, and item m5 is then added
- **THEN** the card is placed after m2 at first, after m4 once m3 and m4 are added, and still after m4 once m5 is added
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts -g "an open card follows the last item and a resolved card stays where it was resolved"`

#### Scenario: An open card stays at the bottom of the thread

- **WHEN** a thread with earlier messages shows an MCP card with a server that needs sign-in, and a new message is then added to the thread's session file and the window gains focus
- **THEN** the transcript lists the earlier messages, then the new message, then the MCP card, and the card is inside the visible part of the transcript
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "an open card stays after the last transcript item"`

#### Scenario: A resolved card stops moving

- **WHEN** a thread shows an open MCP card after its last message, Skip is clicked on the card's only row, and a new message is then added to the thread's session file and the window gains focus
- **THEN** the transcript lists the MCP card, showing the server as skipped, before the new message
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "a resolved card stays where it was resolved"`

### Requirement: The composer explains an MCP block

While the composer is blocked by an open MCP card, the system SHALL show a warning notice attached to the composer that names each open server and what it needs, with a Show card action that brings the card into view, and the disabled send button SHALL have a tooltip giving the same reason. Pressing Enter while blocked SHALL bring the card into view and keep the typed text.

#### Scenario: The notice names each open server and what it needs

- **WHEN** a thread shows an MCP card with server "oauth" that needs sign-in and server "down" that failed to connect
- **THEN** the composer's notice names "oauth" as needing sign-in and "down" as failed to connect, offers a Show card button, and does not say "above"; once both rows are skipped the notice is gone
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "the blocked notice names each open server and what it needs"`

#### Scenario: Show card brings the card into view

- **WHEN** a thread with enough messages that its open MCP card is out of view when the transcript is scrolled to the top is scrolled to the top, and Show card is clicked on the composer's notice
- **THEN** the MCP card is inside the visible part of the transcript
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "show card scrolls the card into view"`

#### Scenario: The disabled send button says why

- **WHEN** a thread shows an MCP card with server "oauth" that needs sign-in and text is typed in the composer
- **THEN** the send button is disabled and its tooltip names "oauth" and says it must be signed in or skipped before sending
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "the disabled send button explains why in its tooltip"`

#### Scenario: Enter while blocked brings the card into view

- **WHEN** a thread with enough messages that its open MCP card is out of view when the transcript is scrolled to the top is scrolled to the top, text is typed in the composer, and Enter is pressed
- **THEN** the MCP card is inside the visible part of the transcript, no user message is added, and the composer keeps the typed text
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "enter while blocked scrolls the card into view"`
