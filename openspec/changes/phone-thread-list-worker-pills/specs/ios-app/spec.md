## ADDED Requirements

### Requirement: The thread screen shows the task pill row and a read-only box for workers

The thread screen SHALL draw the core's `pills` as a row of buttons right above the composer, with the selected pill marked. A tap SHALL open that thread. When the view has `read_only`, the screen SHALL draw the notice and a "Chat with Lead" button in place of the composer. The demo SHALL have a task: lead "Add a pricing page" with a designer and an implementer.

#### Scenario: A worker pill opens the read-only worker and Chat with Lead returns to the lead

- **WHEN** the user taps "Try demo" and opens "Add a pricing page"
- **THEN** the pills "Lead", "Designer" and "Implementer" show in that order, above the composer field, and only "Lead" is selected
- **AND** the thread list showed no row for `demo-6` or `demo-7`
- **WHEN** the user taps the "Implementer" pill
- **THEN** within 10 seconds only "Implementer" is selected, the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary." and the "Chat with Lead" button show, and the composer field does not exist
- **WHEN** the user taps "Chat with Lead"
- **THEN** within 10 seconds only "Lead" is selected, the composer field shows, and the notice does not exist
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker`
