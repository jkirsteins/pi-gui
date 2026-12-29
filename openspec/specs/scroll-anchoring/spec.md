# scroll-anchoring Specification

## Purpose

TBD - created by archiving change scroll-anchoring. Update Purpose after archive.

## Requirements

### Requirement: The shared core decides where the transcript view goes

The shared client core (`crates/pi-client-core/src/viewport.rs`) SHALL decide, for the desktop and the phone: whether the jump-to-latest button shows and whether it says there is new activity; that an own send (send, queue, steer, or a card answer from the composer) brings the view to the bottom and follows again; and on the phone, whether a size change pins the view to the bottom. The window's TypeScript SHALL hold none of these decisions.

#### Scenario: The button shows away from the bottom and says when new content arrived

- **WHEN** the shared suite case `suite_jump_button_shows_away_from_the_bottom_and_says_when_new_content_arrived` runs on the phone core and on the window core
- **THEN** with the view following, the button is hidden, also 300 from the bottom
- **AND** with the view not following, the button is hidden 40 from the bottom and shows as "latest" 41 from the bottom
- **AND** after the host adds a row while the view does not follow, the button shows as "new activity"
- **AND** after the view follows again, the button is hidden, and after it stops following again 300 from the bottom with no new row, the button shows as "latest"
- **AND** after the surface opens another thread and that view is 300 from the bottom and not following, the button shows as "latest"
- **AND** `node scripts/check-client-core-suite.mjs` lists the case on both surfaces and both runs pass
- **Verified by:** `node scripts/check-client-core-suite.mjs`

#### Scenario: An own send brings the view to the bottom and follows again

- **WHEN** the shared suite case `suite_own_send_brings_the_view_to_the_bottom_and_follows_again` runs on the phone core and on the window core, with the view 500 from the bottom, not following, and the button shown as "new activity"
- **THEN** after the user sends "hello", the surface asked to go to the bottom exactly once (the window: one `jump-to-latest` effect in the send's result; the phone: `scroll.to_bottom` rose by one)
- **AND** the button is hidden and the view follows
- **AND WHEN** the host adds a row with no send from the surface
- **THEN** the surface asked to go to the bottom no more times
- **AND** the owner guard passes, so no file under `apps/desktop/src` and no `contracts/client-core.ts` has more decisions or React state hooks than its entry in `scripts/client-core-ratchet.json`
- **Verified by:** `node scripts/check-client-core-suite.mjs && node scripts/check-client-core-owner.mjs`

#### Scenario: A size change while the user scrolls never pins the view to the bottom

- **WHEN** the core test feeds a phone viewport that follows at the bottom a size change where the content grows by 200 while the scroll phase is idle, then the same while the phase is interacting, tracking or decelerating, then a size change in idle phase whose top edge moved up by 30, then a size change after the user scrolled up and the phase went back to idle, then a container that shrinks by 300 in idle phase while following
- **THEN** only the first change and the last change ask to go to the bottom
- **AND** after each change that did not ask, the view does not follow and the button shows
- **AND** on the desktop, small upward wheel input while an answer streams moves the view up on every step and never back down
- **Verified by:** `cargo test -p pi-client-core --test viewport && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/timeline-viewport.spec.ts -g "small upward wheel input escapes bottom while typing and streaming overlap"`

### Requirement: The desktop timeline follows the core's decisions

The desktop timeline SHALL show the button the core decides, inside the timeline pane, reading "Jump to latest" or "New activity below". Clicking it SHALL bring the view to the bottom at once. A failed transcript SHALL show no button. An own send from the desktop composer SHALL bring the view to the bottom.

#### Scenario: The desktop button shows away from the bottom and hides at the bottom

- **WHEN** an idle desktop thread with 60 long seeded messages is scrolled 900 px up from the bottom
- **THEN** the `timeline-jump` button reads "Jump to latest", and its box lies inside the box of `timeline-pane`
- **AND WHEN** the view is scrolled to 20 px from the bottom without reaching it
- **THEN** no `timeline-jump` button shows
- **AND WHEN** the view is scrolled 900 px up again and the assistant streams 3 deltas
- **THEN** the first visible row keeps its place and the button reads "New activity below"
- **AND WHEN** the button is clicked
- **THEN** the view is 2 px or less from the bottom in the next animation frame, and no button shows
- **AND WHEN** the view is scrolled 900 px up, the user selects another thread and comes back
- **THEN** the button reads "Jump to latest" without any further scroll
- **AND** a thread with 3 short messages, an empty thread, and a thread whose transcript failed to load show no button
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/timeline-jump.spec.ts -g "the jump button shows away from the bottom and hides at the bottom"`

#### Scenario: A desktop send, queue, steer or card answer brings the view to the bottom

- **WHEN** an idle desktop thread with 60 long seeded messages is scrolled 900 px up, and the user types "own send" and presses Enter
- **THEN** the view is 2 px or less from the bottom, the row "own send" is visible above the composer, and no button shows
- **AND WHEN** the thread runs, the view is scrolled 900 px up, and the user types "queued one" and presses Enter
- **THEN** the view is 2 px or less from the bottom
- **AND WHEN** the view is scrolled 900 px up and the user types "steer one" and presses the steer shortcut
- **THEN** the view is 2 px or less from the bottom
- **AND WHEN** the thread is idle with an open question card, the view is scrolled 900 px up, and the user types "typed answer" in the composer and clicks send
- **THEN** the view is 2 px or less from the bottom
- **AND WHEN** the view is scrolled 900 px up and a user message "from elsewhere" arrives through a session event, not from this composer
- **THEN** the view stays more than 300 px from the bottom
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/timeline-jump.spec.ts -g "an own send, queue, steer or card answer brings the view to the bottom"`

### Requirement: The phone transcript follows the core's decisions

The phone transcript SHALL report its geometry and scroll phase to the core, and SHALL scroll to the bottom each time the core raises `scroll.to_bottom`. The geometry SHALL be the part of the transcript that shows between the header and the composer, or the keyboard when it is open: its top edge, its bottom edge and the height of the content. The transcript SHALL draw every loaded row, so that the height of the content is exact. A scroll to the bottom SHALL end with the last row just above the composer. It SHALL show the button the core decides over the bottom edge of the transcript, reading "Jump to latest" or "New activity below", with the identifier `jump-to-latest`. A scroll event that changes no decision SHALL not render.

#### Scenario: The phone core jumps on its own sends only and renders scroll events only on change

- **WHEN** the phone core test opens a thread with 50 entries, reports a user scroll that ends 600 points from the bottom, and then sends, in turn, `Send` with "one", `Queue` with "two" and `Steer` with "three" while the thread runs, and `Send` with "typed answer" while a card shows
- **THEN** after each, `scroll.to_bottom` rose by one and `scroll.button` is `Hidden`
- **AND** a blank `Send` and a `Queue` that finishes a queued edit leave `scroll.to_bottom` as it was
- **AND** a user entry the desktop adds leaves `scroll.to_bottom` as it was
- **AND** `JumpToLatest` raises `scroll.to_bottom` by one
- **AND** a `TranscriptGeometry` event equal to the last one renders nothing
- **Verified by:** `cargo test -p pi-remote-core --test scroll`

#### Scenario: On the simulator, the button works, a drag during a stream stays, and a send lands at the bottom

- **WHEN** the simulator app pairs with a real desktop, opens a thread, and sends "fill", and the desktop answers with 120 lines
- **THEN** at the bottom no `jump-to-latest` button exists
- **AND WHEN** the test swipes the transcript down twice
- **THEN** the `jump-to-latest` button reads "Jump to latest"
- **AND WHEN** it is tapped
- **THEN** the button goes away and the line "Line 120" is hittable
- **AND WHEN** the app sends "stream", the desktop streams 60 lines 250 ms apart, and the test swipes the transcript down three times while the lines arrive
- **THEN** the button reads "New activity below", and 3 seconds later it still shows
- **AND WHEN** the button is tapped after the stream ends
- **THEN** the line "Streamed 60" is hittable and the button goes away
- **AND WHEN** the test swipes the transcript down twice and sends "after scroll"
- **THEN** the text "after scroll" is hittable and no `jump-to-latest` button exists
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app jumps to the latest, keeps a drag during a stream and lands a send at the bottom"`

#### Scenario: On the simulator, the end of the transcript stays just above the composer

- **WHEN** the simulator app pairs with a real desktop, opens the thread "Alpha", and sends "fill", "short" and "long", and the desktop answers with 120 lines, with "Scripted reply" and with 16 paragraphs "Para 1." to "Para 16." of about 360 characters each
- **THEN** with the keyboard open, the lowest text of the transcript ends 0 to 40 points above the top edge of `composer`
- **AND WHEN** the test goes back to the thread list and opens "Alpha" again, four times
- **THEN** each time, 2 seconds after the text "Para 16." shows, the lowest text of the transcript ends 0 to 40 points above the top edge of `composer`, and no `jump-to-latest` button exists
- **AND WHEN** the test drags the transcript down by 100 points
- **THEN** the `jump-to-latest` button shows
- **AND WHEN** it is tapped
- **THEN** the button goes away and the lowest text of the transcript ends 0 to 40 points above the top edge of `composer`
- **AND WHEN** the app sends "card" and a project tool of the desktop opens a card with two options of two lines each
- **THEN** with the keyboard open, the bottom edge of `card-options` is 0 to 60 points above the top edge of `composer`
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app keeps the end of the transcript just above the composer"`
