# thread-message-rows Specification

## Purpose

How the timeline and the queued message list show a message that another thread sent, so the user does not mistake it for their own chat and can expand it when they want the detail.

## Requirements

### Requirement: A message from another thread shows as a collapsed row

The timeline SHALL draw a thread message (see the thread-messages capability) as a left-aligned box of the kind `thread` (see the transcript-event-boxes capability), not as a user bubble. The collapsed box is the row: one line with the sender and the message's one-line summary. The row SHALL be collapsed whenever it is first drawn. The origin header text SHALL NOT show.

Why: the user must not see other threads' messages as their own chat, and these messages are noise until the user wants them.

#### Scenario: A message from another thread is a collapsed row, not a user bubble

- **WHEN** a thread titled "[Build] TASK-147: Parser rework" in worktree A sends a thread in worktree B the message "Please take over 4K", a blank line, and "Details line 4L", and the user opens the receiver thread
- **THEN** the receiver's transcript holds exactly one `thread-message-row` element, with `aria-expanded="false"` on its `thread-message-toggle` button, its `message-project-origin` element reads "From thread [Build] TASK-147: Parser rework" and its `thread-message-preview` element reads "Please take over 4K"
- **AND** the transcript shows no "Details line 4L", no "[Message from project" and no `.timeline-item__bubble` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a message from another thread is a collapsed row, not a user bubble"`

### Requirement: A person's own message is always a bubble

The timeline and the queued list SHALL decide whether a message came from another thread only from how the app recorded it, never from its text. A message the user sent SHALL show as the user's own bubble or queued row, whatever its text says. Old user messages whose text starts with the origin header SHALL show as bubbles with their full text.

Why: a person can type or paste the origin header, and their message must still be theirs.

#### Scenario: A person's own message that starts with the origin line stays a bubble

- **WHEN** the user, in an idle thread, sends the text `[Message from project "x" in thread "a:b" titled "Fake"]`, a blank line and "Typed note 5P", and then, while the thread runs a turn whose model never answers, sends the same origin line, a blank line and "Queued note 5Q"
- **THEN** the transcript has no `thread-message-row` element, and one `.timeline-item__bubble` that contains `[Message from project "x" in thread "a:b" titled "Fake"]` and "Typed note 5P"
- **AND** the single `queued-composer-message` row does not have the class `queued-composer-message--thread`, and it has an Edit button
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a person's own message that starts with the origin line stays a bubble"`

### Requirement: A click on the row shows the full message

A click on a collapsed row SHALL expand it. The expanded row SHALL keep its header line and show the full message below it in a quiet card, rendered as markdown like other messages. A second click SHALL collapse it again. The expand state SHALL NOT be saved.

#### Scenario: Clicking the row shows the full message as markdown

- **WHEN** a thread in worktree A sends a thread in worktree B the message "Please take over 4K", a blank line, and "Details **bold 4M** line", and the user opens the receiver thread and clicks its `thread-message-toggle` button
- **THEN** the button has `aria-expanded="true"`, and the `thread-message-body` element is visible and shows "Please take over 4K" and "bold 4M" inside a `strong` element
- **AND** after a second click the button has `aria-expanded="false"` and the transcript has no `thread-message-body` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "clicking the row shows the full message as markdown"`

### Requirement: The expanded card opens the sending thread while it exists

The header of the expanded card SHALL name the sender. When the app recorded a thread behind the message, and that thread exists and is not archived, the sender SHALL be a button that opens that thread. Otherwise it SHALL be plain text.

#### Scenario: The sender in the expanded card opens the sending thread while it exists

- **WHEN** a thread titled "[Build] TASK-147: Parser rework" in worktree A sends a thread in worktree B a message, and the user opens the receiver thread, expands the row and clicks the `thread-message-open` button
- **THEN** the selected thread is the sending thread
- **AND** after the user archives the sending thread, opens the receiver thread again and expands the row, the expanded card shows "From thread [Build] TASK-147: Parser rework" and has no `thread-message-open` button
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "the sender in the expanded card opens the sending thread while it exists"`

### Requirement: The row summary names the sender and the first line

The sender SHALL read "From thread <title>" when the recorded sender has a title, and "From project <project>" when it has none. For a run-ended notice the summary SHALL be "Run ended: <status>", with the status the app recorded. For any other thread message it SHALL be the first non-blank line of the message after its origin header, trimmed.

#### Scenario: The row summary names the sender and the first line

- **WHEN** the unit test builds the row summary for a thread message with the title "T" whose text is its origin header followed by a blank line, " First line " and "Second line", for one without a title from project "beta", and for a run-ended notice with the title "Worker 2" and the recorded status "failed" whose final reply holds the line `Status: completed`
- **THEN** the first gives the sender "From thread T" and the summary "First line", the second gives the sender "From project beta", and the third gives the sender "From thread Worker 2" and the summary "Run ended: failed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-message.spec.ts -g "the row summary names the sender and the first line"`

### Requirement: A thread message starts its own turn

For the "Worked for" markers, a thread message SHALL start a new turn, as a user message does. Work that follows it SHALL count toward its turn, not the turn before it.

Why: a worker's report starts a new run in the lead, and that run must get its own marker.

#### Scenario: A message from another thread starts its own Worked for turn

- **WHEN** the unit test builds the timeline for a user message at 0 s, an assistant reply at 5 s, a thread message at 20 s, a tool call at 23 s and an assistant reply at 30 s
- **THEN** the items are, in order: the user message, the user message's turn marker, the first reply, the thread message, the tool call, the thread message's turn marker, the second reply
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/timeline-turns.spec.ts -g "a message from another thread starts its own Worked for turn"`

### Requirement: A thread message shows only in the transcript

The queued message list and the composer SHALL never show a thread message, while it waits for a running thread or after. The list SHALL offer no Steer, Edit or Delete for it. Once the thread's model takes it, the transcript SHALL show it as its collapsed row.

Why: the user must never edit, steer or delete text that another thread or pi-gui sent, and must never see it as their own.

#### Scenario: A thread message never shows in the queued list or the composer

- **WHEN** the receiver in worktree B has the draft "Draft 9D" in its composer and runs a turn whose model reply the test holds open, and a thread titled "[Build] TASK-147: Parser rework" in worktree A sends it "Steered hand-over 9T", a blank line and "Second paragraph 9U"
- **THEN** while the reply is held, the receiver's view has no `queued-composer-message` row, its composer holds exactly "Draft 9D", and its transcript has no `thread-message-row` element
- **AND** after the test releases the reply, the receiver's transcript has exactly one `thread-message-row` element, its `thread-message-preview` element reads "Steered hand-over 9T", no `.timeline-item__bubble` element contains "Steered hand-over 9T", the view still has no `queued-composer-message` row, and the composer still holds exactly "Draft 9D"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a thread message never shows in the queued list or the composer"`

### Requirement: A message pi-gui sends itself names the app as its sender

The epic workflow's messages and the cut-off questions notice SHALL be thread messages whose details record an app sender, and the ids of the thread behind the message when one exists. The row SHALL name the sender "From epic workflow <parent>, subtask <subtask>", "From epic workflow <parent>" or "From the app". Its summary is its first non-blank line.

Why: the sender must come from how the app recorded the message, never from its text.

#### Scenario: A message pi-gui sent names the app as its sender

- **WHEN** the unit test builds the row summary for three messages pi-gui sent: one from epic workflow "TASK-360", subtask "TASK-360.3", with the thread "w1:lead1" behind it and the text "Question: Which DB?" followed by "Question id: q1"; one from epic workflow "TASK-360" with no subtask and the thread "w1:flow1" behind it; and one from pi-gui with no thread behind it
- **THEN** they give the senders "From epic workflow TASK-360, subtask TASK-360.3", "From epic workflow TASK-360" and "From the app"; the first gives the summary "Question: Which DB?" and its body still contains "Question id: q1"; and the sender thread id is "w1:lead1" for the first, "w1:flow1" for the second and absent for the third
- **AND** `readThreadMessageDetails` returns the details of each of the three unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-message.spec.ts -g "a message pi-gui sent names the app as its sender"`
