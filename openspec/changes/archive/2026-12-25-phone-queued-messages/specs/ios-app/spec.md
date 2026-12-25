## ADDED Requirements

### Requirement: The thread screen shows the queue above the composer with the desktop's actions

The thread screen SHALL show the core's `ThreadView.queue` right above the composer of a thread that is not read-only. Each item SHALL show its text, and Steer, Edit and Delete only when the core offers them. While the core's composer edits a queued message, the screen SHALL show "Editing queued message" with a Cancel button, and the composer's primary button SHALL be Queue. The composer field SHALL take the text of each new `composer.fill`.

#### Scenario: Queued messages show and act like the desktop's

- **WHEN** the app runs the demo and the user opens the running thread "Refactor the router"
- **THEN** the queue shows "Then update the changelog" with Steer, Edit and Delete, and "Fix this line - 1 annotation" with Steer and Delete and no Edit
- **AND** after the user types "Add a test" and taps Queue, the queue also shows "Add a test" and the field is empty
- **AND** after the user types "draft" and taps Edit on "Add a test", the field holds "Add a test" and "Editing queued message" shows; after the user replaces the text with "Add two tests" and taps Queue, the item shows "Add two tests", "Add a test" is gone, and "Editing queued message" is gone
- **AND** after the user types "draft" again, taps Edit on "Add two tests" and taps Cancel, the field holds "draft" and the item still shows "Add two tests"
- **AND** after the user taps Steer on "Then update the changelog", it leaves the queue and shows in the transcript
- **AND** after the user taps Delete on "Fix this line - 1 annotation", it leaves the queue
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testQueuedMessagesShowAndActLikeTheDesktop`
