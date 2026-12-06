# Spec Delta

## ADDED Requirements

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

The MCP card SHALL stay after the same transcript item, with the same rows and states, when the thread's transcript is read again from pi's session file.

#### Scenario: The card survives a transcript reload

- **WHEN** a thread shows an MCP card, its session file is then changed outside the app, and the window gains focus so the transcript is read again from the session file
- **THEN** the MCP card is still shown, after the same transcript item as before, with the same rows and states
- **Verified by:** `pnpm --dir apps/desktop run test:core:mcp-thread-card -g "card keeps its place after the transcript is reloaded"`

### Requirement: An open MCP card blocks the composer

While the MCP card in a thread has a row that is neither connected nor skipped, the system SHALL refuse to send a message typed in that thread's composer and SHALL show why next to the composer. A turn already running when the card appears SHALL continue. When every row is resolved, the composer SHALL send normally.

#### Scenario: Composer cannot send while the card is open

- **WHEN** a thread shows an MCP card with a server that needs sign-in, and a message is typed in the composer and Enter is pressed and the send button is clicked
- **THEN** no user message is added to the transcript, the model receives no request, the composer keeps the typed text, and the composer says the MCP servers on the card must be signed in or skipped first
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
