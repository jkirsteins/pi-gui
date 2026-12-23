## ADDED Requirements

### Requirement: The thread screen opens the thread's intent in a sheet

When the open thread's view has an `intent`, the thread screen's navigation bar SHALL show an "Intent" button (`intent-button`) that opens a sheet (`intent-sheet`) titled "Intent" with a "Done" button. The sheet SHALL show the `note` (`intent-note`), if any, above the blocks, drawn like reply blocks with diagrams, and SHALL follow the core's current view while open. Without an `intent` the button SHALL NOT show.

#### Scenario: The sheet shows the confirmed understanding with its diagram, the same in the lead and its worker

- **WHEN** the user starts the demo, opens "Run epic TASK-30", taps the "TASK-30.1" pill (the subtask lead "Add a pricing page"), taps "Intent", taps "Done", taps the "Designer" pill and taps "Intent" again
- **THEN** both times `intent-sheet` shows a text containing "pricing page", no `intent-note`, and one element whose identifier starts with `diagram-mermaid:` with the value "loaded"
- **AND** both times the diagram element has the same identifier
- **AND** after "Done" the sheet is gone and `read-only-notice` shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testIntentSheetShowsTheUnderstandingInLeadAndWorker`

#### Scenario: The sheet marks an unconfirmed task and shows a plain thread's first message

- **WHEN** the user starts the demo, opens "Write the release notes" and taps "Intent"; then closes the sheet and the thread and opens "Add an offline banner" and taps "Intent"
- **THEN** in "Write the release notes", `intent-note` reads "Not confirmed yet." and is above the first text of the sheet
- **AND** in "Add an offline banner", there is no `intent-note` and the sheet shows the text "Question 0", that thread's first user entry
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testIntentSheetMarksAnUnconfirmedTaskAndShowsAPlainThread`

#### Scenario: The open sheet follows a live change of the intent

- **WHEN** the user starts the demo, opens "Write the release notes", sends "Confirm it", and at once taps "Intent", and keeps the sheet open
- **THEN** right after the tap, `intent-note` reads "Not confirmed yet."
- **AND** within 20 seconds, without closing the sheet, `intent-note` is gone and the sheet shows the heading "Release notes" and a text containing "2.0 release notes"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testIntentSheetFollowsALiveChange`

#### Scenario: The Intent button keeps the layout and touch rules

- **WHEN** the UI tests walk the thread "Approve the dark mode design" and the running thread "Add an offline banner", both of which show the Intent button
- **THEN** no element leaves the window or overlaps another, by the probe's rules, and the Intent button is at least 44 points wide and 44 points high
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`
