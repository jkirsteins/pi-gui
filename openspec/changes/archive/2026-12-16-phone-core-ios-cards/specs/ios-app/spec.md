## ADDED Requirements

### Requirement: A question shows in the transcript, and the card above the composer answers it

The thread screen SHALL draw each question item where it was asked, with its subtask label, heading, and "Waiting for your answer" or its outcome. A waiting question SHALL show its sections; an answered one SHALL show them after a tap. A tap on a section SHALL load it. While the core shows a card, a card bar above the composer SHALL show its subtask label, heading, options with a tick, and its close button. The composer's Send SHALL send the answer.

#### Scenario: The demo approval is read and answered with an option and text, with text alone, and cancelled

- **WHEN** the user taps "Try demo"
- **THEN** the row "Approve the dark mode design" shows "Needs you"
- **WHEN** the user opens it
- **THEN** the card bar shows "TASK-15 Dark mode", the heading "Approve the dark mode design", the option "Confirm" and "Cancel", and the composer shows Send and no Steer or Queue
- **AND** question 6 shows "TASK-15 Dark mode", "Waiting for your answer" and the text "Switch the app to a dark theme when the system is dark."
- **WHEN** the user taps the section "Design"
- **THEN** "End of the design." shows
- **WHEN** the user taps "Confirm", types "Ship it" and taps Send
- **THEN** the card bar is gone, question 6 shows the outcome "Confirm", "Ship it" shows as a message, and the text "Switch the app to a dark theme when the system is dark." no longer shows
- **AND** after a tap on question 6 the text "Switch the app to a dark theme when the system is dark." shows again
- **AND** back in the thread list the row "Approve the dark mode design" does not show "Needs you"
- **WHEN** the app is launched again, the user starts the demo, opens the thread, types "Not yet" and taps Send
- **THEN** question 6 shows the outcome "Not answered"
- **WHEN** the app is launched again, the user starts the demo, opens the thread and taps "Cancel"
- **THEN** the card bar is gone and question 6 shows the outcome "Cancel"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testDemoApprovalIsReadAndAnswered`

### Requirement: The app answers a real desktop's card through a local relay and shows a lost race

A desktop in app test mode SHALL have the test hooks `holdPhoneCommands()`, `heldPhoneCommands(): number` and `releasePhoneCommands()`. While held, the desktop SHALL keep each `command` message from the phone in a queue and pass every other message on at once. Release SHALL pass the queued commands on in order and stop holding. The hooks SHALL NOT exist outside app test mode.

#### Scenario: The simulator app answers a card, loses a race to the desktop, and follows the needs-you mark

- **WHEN** a pi-gui desktop in e2e test mode has a thread "Alpha", a project tool that asks the choice named in its arguments with the context "We need one store." and logs each answer, and a scripted model that calls it with "Which database?" (Postgres, SQLite) after "start" and with "Which cache?" (Redis, None) after "again", and the app on a new simulator pairs through a local relay
- **AND** the window sends "start" in Alpha
- **THEN** the app's row "Alpha" shows "Needs you", and in Alpha the card bar shows "Which database?" with "Postgres", "SQLite" and "Dismiss", and the question shows "We need one store."
- **WHEN** the app taps "SQLite", types "keep it small" and taps Send
- **THEN** the tool's log holds "SQLite", the model gets the user message "keep it small", and the app's question shows the outcome "SQLite"
- **WHEN** the test holds phone commands, the window sends "again", the app taps "Redis" and Send, and once the desktop holds 1 command the window ticks "None" and sends, and the test releases the commands
- **THEN** the app shows "Answered on the desktop: None", its question for "Which cache?" shows the outcome "None", and the tool's log holds exactly "SQLite" and "None"
- **AND** back in the thread list the app's row "Alpha" does not show "Needs you"
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark"`
