## ADDED Requirements

### Requirement: The core shows the open thread's MCP wait as a card

The thread view SHALL have an MCP card for the first MCP wait of the open thread when no question card shows. The card SHALL name the server, say what is going on, hold the last thing that went wrong, and offer the actions of the wait's state: a sign-in, check again for a failed server, and "Continue without it" always. The message box SHALL stay usable. A button SHALL do nothing while the core is not connected or while an earlier command of this card waits for its result.

#### Scenario: The card follows the wait and sends its actions

- **WHEN** a paired core has a read-only thread open, and changes bring the wait m1 for "github" in turn in the states `needs_sign_in` with the error "The user denied access", `starting`, `on_mac`, `failed` with the error "refused", and `checking`
- **THEN** the card's heading is `Waiting for MCP server "github"` each time; "Continue without it" is offered each time; the sign-in button is "Sign in", none, "Sign in here", none and none; check again is offered only in `failed`; the status lines are none, "Starting sign-in...", "Sign-in is open on the Mac.", none and "Connecting..."; and the message is the error in the first and fourth
- **WHEN** the user taps check again in `failed` and the desktop refuses with "This card is closed.", and then taps "Continue without it" and the desktop accepts and sends an empty list
- **THEN** the desktop gets `check_again` and then `skip` for m1, the card shows "This card is closed." after the first, and there is no MCP card after the second
- **WHEN** the thread has the wait m1 and an open question card
- **THEN** only the question card shows, and the MCP card shows after the question card is gone
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mcp_waits the_card_follows_the_wait_and_sends_its_actions`

### Requirement: The core opens and closes the sign-in page

After a tap on the card's sign-in button, the core SHALL ask the app to open the wait's sign-in page as soon as the wait has a link. It SHALL NOT open a page the user did not ask for on this phone. When the user closes the page, or it cannot open, the card SHALL stay and say so, and the sign-in SHALL be cancelled on the desktop. The core SHALL close the page when the wait or its link is gone or another thread opens.

#### Scenario: A sign-in opens the page and sends the caught redirect

- **WHEN** the open thread has the wait m1 in `needs_sign_in`, the user taps "Sign in", the desktop accepts it and changes the wait to `sign_in_open` with a link, and the app answers the page with a caught redirect
- **THEN** the desktop gets `sign_in`, the app is asked once to open the page with that link and redirect address, the desktop then gets one `finish_sign_in` with exactly the caught URL, and the card's status is "Finishing sign-in on the Mac..."
- **WHEN** the wait goes back to `needs_sign_in` with an error and the user taps "Sign in" again
- **THEN** the card showed that error before the tap, and the desktop gets a second `sign_in`
- **WHEN** another core opens a thread whose wait is already in `sign_in_open`
- **THEN** no page opens until the user taps "Sign in", and then it opens without a new command
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mcp_waits a_sign_in_opens_the_page_and_sends_the_caught_redirect`

#### Scenario: A closed page keeps the card, and an ended wait closes the page

- **WHEN** the page of the wait m1 is open and the app answers that the user closed it
- **THEN** the card shows "You closed the sign-in page.", the desktop gets `cancel_sign_in`, and after the wait is back in `needs_sign_in` the card still shows that text and offers "Sign in"
- **WHEN** in a second run the app answers that the page could not open
- **THEN** the card shows "The sign-in page could not open." and the desktop gets `cancel_sign_in`
- **WHEN** in further runs, with the page open, the wait goes away, the wait goes back to `needs_sign_in` with the error "Timed out", and another thread is opened
- **THEN** each time the app is asked once to close the page and the desktop gets no `cancel_sign_in`, and in the second the card shows "Timed out"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mcp_waits a_closed_page_keeps_the_card_and_an_ended_wait_closes_the_page`

### Requirement: The core hands the caught redirect to the desktop once

The core SHALL send the caught redirect to the desktop once. Without a session it SHALL keep it in memory only, and SHALL send it after the next snapshot in which the wait still has the same link. The core SHALL NOT save the redirect.

#### Scenario: A redirect caught while offline is sent after the reconnect

- **WHEN** the page of the wait m1 is open, the socket closes, the app answers with a caught redirect, and the core connects again and gets a snapshot with m1 and the same link
- **THEN** the desktop gets exactly one `finish_sign_in` with the caught URL, after that snapshot
- **AND** when the snapshot has no wait, or m1 with another link, the desktop gets none
- **AND** in each case no byte string the core asked the app to store contains the caught `code`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mcp_waits a_redirect_caught_while_offline_is_sent_after_the_reconnect`
