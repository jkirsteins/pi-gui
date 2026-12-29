## ADDED Requirements

### Requirement: A downward drag on the transcript closes the keyboard

While the keyboard is open, the transcript SHALL close it interactively. A drag that moves down from the transcript into the keyboard SHALL pull the keyboard down with the finger, and the keyboard SHALL close when the finger lifts.

#### Scenario: Dragging the transcript down closes the keyboard

- **WHEN** the user taps "Try demo", opens "Approve the dark mode design" and taps the composer field
- **THEN** the keyboard shows
- **WHEN** the user presses the middle of the transcript and drags slowly down to the bottom edge of the window
- **THEN** within 5 seconds the keyboard is gone
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTranscriptDragClosesTheKeyboard`

### Requirement: The card is the last item of the transcript

While the core shows a card, the thread screen SHALL draw it as the last item inside the transcript, not in the composer or the read-only box. The card SHALL show every option at full height, with no scroll area of its own. When the transcript is at the bottom and the keyboard opens or a card arrives, the transcript SHALL stay at the bottom. Scrolling up SHALL move the card out of view; scrolling back down SHALL show it again.

#### Scenario: A card with many options is reachable with the keyboard open

- **WHEN** the demo runs with the debug seam `PI_TEST_COMPOSER=many-options`, so the card has the 10 options "Option 1" to "Option 10", and the user opens "Approve the dark mode design" and taps the composer field
- **THEN** the keyboard shows
- **AND** the card's heading and its 10 options are inside the transcript scroll view and not inside the composer, and the card's options hold no scroll view
- **AND** within 2 seconds the last option is hittable without any scrolling, its frame lies inside the transcript's frame, and its bottom is above the top of the composer
- **WHEN** the user drags inside the transcript, in short slow drags that stay above the keyboard, to reach each option
- **THEN** each of the 10 options becomes hittable, is at least 44 points high, and the keyboard is still open
- **WHEN** the user swipes down on the transcript 3 times
- **THEN** the last option is not hittable
- **WHEN** the user swipes up on the transcript, up to 10 times, until the last option is hittable
- **THEN** the last option is hittable
- **WHEN** the user drags until the first option is hittable and taps it
- **THEN** within 5 seconds the first option's value is "checked"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testCardIsTheLastItemOfTheTranscript`

#### Scenario: A card that arrives while the keyboard is open shows at the bottom

- **WHEN** the demo runs with the debug seam `PI_TEST_COMPOSER=many-options,late-card`, so the card shows 3 seconds after the thread screen appears, and the user opens "Approve the dark mode design"
- **THEN** the card's heading does not exist
- **WHEN** the user taps the composer field
- **THEN** the keyboard shows
- **AND** within 10 seconds the card's last option exists, and within 2 more seconds it is hittable without any scrolling, its frame lies inside the transcript's frame, its bottom is above the top of the composer, and the keyboard is still open
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLateCardShowsAtTheBottom`

#### Scenario: A read-only thread shows the card in the transcript above the read-only box

- **WHEN** the demo runs with the debug seam `PI_TEST_COMPOSER=read-only`, so the thread gets a read-only notice, and the user opens "Approve the dark mode design"
- **THEN** the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary." shows and the composer field does not exist
- **AND** the card's heading and the option "Confirm" are inside the transcript scroll view, the option is hittable, and its bottom is above the top of the notice
- **WHEN** the user taps "Confirm"
- **THEN** within 5 seconds its value is "checked", and the read-only box shows a Send button whose top is below the bottom of "Confirm"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testReadOnlyThreadShowsTheCardInTheTranscript`

## MODIFIED Requirements

### Requirement: A question shows in the transcript, and the card at the end of the transcript answers it

The thread screen SHALL draw each question item where it was asked, with its subtask label, heading, and "Waiting for your answer" or its outcome. A waiting question SHALL show its sections; an answered one SHALL show them after a tap. A tap on a section SHALL load it. While the core shows a card, a card at the end of the transcript SHALL show its subtask label, heading, options with a tick, and its close button. The composer's Send SHALL send the answer.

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

### Requirement: The composer looks like the desktop composer

The composer SHALL be one rounded framed box holding, from the top, a growing multi-line field with the desktop placeholder, and a bottom row. The bottom row SHALL hold the model and thinking chips (display only, each when the core gives a value), a spinner while the thread runs, a disabled `+` button and the primary button. The card row SHALL show its options when the card appears, a chevron that hides and shows them, and an x that closes the card.

#### Scenario: The idle demo thread with a card shows the desktop's composer parts

- **WHEN** the user taps "Try demo" and opens "Approve the dark mode design"
- **THEN** the field shows the placeholder "Ask pi to inspect the repo, run a fix, or continue the current thread...", the chips show "claude-bridge:claude-opus-5-5" and "medium", the `+` button exists and is disabled, Send exists and is disabled, and there is no Stop and no running spinner
- **AND** the card row shows the heading "Approve the dark mode design", the option "Confirm", the chevron, and the x with the label "Cancel"
- **WHEN** the user taps the chevron
- **THEN** "Confirm" is gone and the heading still shows
- **WHEN** the user taps the chevron again and types "Ship it"
- **THEN** "Confirm" shows and Send is enabled
- **WHEN** the user types 2 more lines
- **THEN** the field is taller than it was when empty
- **WHEN** the user types 8 more lines, and then 4 more
- **THEN** the field's height after the last 4 lines equals its height before them, because it stops growing at 6 lines
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerLooksLikeTheDesktop`

### Requirement: The card's options tick like the desktop's checkbox rows

Each option of the card at the end of the transcript SHALL draw as the desktop's option row: a rounded mark box, filled with a check when ticked, and the option's label, the whole row one button at least 44 points high. A tap SHALL tick the option, and a tap on the ticked option SHALL untick it. The row SHALL report itself as selected while ticked. The card row's frame, heading, chevron and dismiss button are TASK-360.32.

#### Scenario: An option ticks and unticks

- **WHEN** the user opens the demo thread "Approve the dark mode design" and taps the option "Confirm"
- **THEN** the option's button is selected and its value is "checked"
- **WHEN** the user taps it again
- **THEN** it is not selected and its value is "unchecked"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testCardOptionsTickLikeCheckboxes`

## RENAMED Requirements

- FROM: `### Requirement: A question shows in the transcript, and the card above the composer answers it`
- TO: `### Requirement: A question shows in the transcript, and the card at the end of the transcript answers it`
