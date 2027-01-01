## ADDED Requirements

### Requirement: Quick answers are always on

Quick answers in the sidebar and on phone notifications SHALL need no setting, and Settings SHALL show no switch for them. A saved app state that still holds the value of the old switch SHALL load with all its other values. The old value SHALL have no effect, and the next save SHALL leave it out.

#### Scenario: An ordinary question has no sidebar quick answer

- **WHEN** a thread that is not open asks an ordinary question with two options
- **THEN** its sidebar row shows that the thread waits, with no question or options

#### Scenario: Settings has no switch for quick answers

- **WHEN** the user opens the Experimental features page in Settings
- **THEN** the page has no switch for quick answers

#### Scenario: A saved state with the old switch value still loads

- **WHEN** the app loads and saves a state that holds an unsent draft and the old switch set to off
- **THEN** the draft is kept and the old switch value is gone

### Requirement: The quick answer hides for the open thread and in a collapsed folder

The quick-answer area SHALL NOT show for the thread open in the main view (the Threads screen is shown and the row is the selected thread). It SHALL NOT show for a row listed under a collapsed folder. A click on the row outside the area SHALL still open the thread and SHALL NOT answer the card.

#### Scenario: Hidden for the open thread

- **WHEN** the user opens a thread that has the merge card
- **THEN** the card shows in the thread, still unanswered, and the thread's sidebar row has no quick answer

#### Scenario: Hidden in a collapsed folder

- **WHEN** the user collapses a folder while the row of a thread with the merge card is still listed in it
- **THEN** the row has no quick answer

## MODIFIED Requirements

### Requirement: A replaced card replaces the sidebar quick answer

When a thread's quick-answer card is replaced by another card, the sidebar row SHALL show the quick answer of the new card, also when the thread is still awaiting an answer. An answer in the row SHALL go to the card that the row shows. A press that started on the old card SHALL NOT answer the new one.

#### Scenario: The sidebar quick answer follows the replacement card

- **WHEN** the user presses the mouse button on an option in a row, another card with the same question and options replaces the card before the release, and the user then releases the button and clicks a different option
- **THEN** the new card gets exactly one answer, the option of the later click
- **AND** the old card gets no answer

### Requirement: A failed quick answer shows the failure in the row

When the runtime fails to take a sidebar answer, the card SHALL stay open and the row SHALL show the question again. When the task archive that "Merge and archive" led to fails, the thread SHALL be listed again and its row SHALL be back to normal, with no question. In both cases the row SHALL show the error as an alert inside the row.

#### Scenario: A runtime failure of a sidebar answer keeps the card and asks again

- **WHEN** the user picks an option in a row and the answer fails to reach the thread
- **THEN** the same card stays open, and the row shows its question with all options enabled and the error directly after them

#### Scenario: A failed archive after Merge and archive shows the failure in the row

- **WHEN** the archive of a merged task fails after the user picked "Merge and archive" in its row
- **THEN** the lead is not archived, and its row is listed again as merged, with the error and no quick answer or progress text

### Requirement: A sidebar quick answer answers its card, and a Merge keeps the row

A row with a quick answer SHALL show it after the title: a group named with the card's first title line, one button per option. Pointing at it SHALL highlight the row. A click SHALL answer the card without opening the thread. Until the outcome, it SHALL keep the question, mark the choice, disable every option and show a spinner with the option's `quickAnswerProgress` text, else "Answering...". Then the row SHALL change in one step to its final state, and stay listed after a Merge option.

#### Scenario: The quick answer is part of the thread row

- **WHEN** a thread that is not open has the merge card
- **THEN** its row shows the card's question and all options in order, below the title and inside the row

#### Scenario: Merge from the sidebar joins the merge queue and closes the card

- **WHEN** the user picks "Merge and archive" in a lead's row
- **THEN** the card closes and the lead joins the merge queue
- **AND** the lead is not archived yet, and its row stays listed with no quick answer

#### Scenario: Not yet from the sidebar shows its answer until the card closes

- **WHEN** the user picks "Not yet" in a lead's row
- **THEN** until the outcome the row keeps the question, marks the chosen option, disables all options and shows "Answering..."
- **AND** the row then changes in one step to a normal row with no quick answer

## REMOVED Requirements

### Requirement: An experimental switch turns quick answers on

**Reason**: The user wants quick answers always on.
**Migration**: None. The old saved value is ignored, see "Quick answers are always on".

### Requirement: The quick answer is hidden where the card shows or the row is folded

**Reason**: Its one scenario joined two behaviours. They are now two scenarios. The behaviour does not change.
**Migration**: See "The quick answer hides for the open thread and in a collapsed folder".
