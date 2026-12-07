## ADDED Requirements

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

## MODIFIED Requirements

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
