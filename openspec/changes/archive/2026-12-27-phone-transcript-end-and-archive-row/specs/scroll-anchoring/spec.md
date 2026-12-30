## MODIFIED Requirements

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
