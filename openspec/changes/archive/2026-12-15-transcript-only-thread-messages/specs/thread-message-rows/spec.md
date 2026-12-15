## ADDED Requirements

### Requirement: A thread message shows only in the transcript

The queued message list and the composer SHALL never show a thread message, while it waits for a running thread or after. The list SHALL offer no Steer, Edit or Delete for it. Once the thread's model takes it, the transcript SHALL show it as its collapsed row.

Why: the user must never edit, steer or delete text that another thread or pi-gui sent, and must never see it as their own.

#### Scenario: A thread message never shows in the queued list or the composer

- **WHEN** the receiver in worktree B has the draft "Draft 9D" in its composer and runs a turn whose model reply the test holds open, and a thread titled "[Build] TASK-147: Parser rework" in worktree A sends it "Steered hand-over 9T", a blank line and "Second paragraph 9U"
- **THEN** while the reply is held, the receiver's view has no `queued-composer-message` row, its composer holds exactly "Draft 9D", and its transcript has no `thread-message-row` element
- **AND** after the test releases the reply, the receiver's transcript has exactly one `thread-message-row` element, its `thread-message-preview` element reads "Steered hand-over 9T", no `.timeline-item__bubble` element contains "Steered hand-over 9T", the view still has no `queued-composer-message` row, and the composer still holds exactly "Draft 9D"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a thread message never shows in the queued list or the composer"`

### Requirement: A message pi-gui sends itself names the app as its sender

The epic workflow's messages and the cut-off questions notice SHALL be thread messages whose details record an app sender, and the ids of the thread behind the message when one exists. The row SHALL name the sender "From epic workflow <parent>, subtask <subtask>", "From epic workflow <parent>" or "From pi-gui". Its summary is its first non-blank line.

Why: the sender must come from how the app recorded the message, never from its text.

#### Scenario: A message pi-gui sent names the app as its sender

- **WHEN** the unit test builds the row summary for three messages pi-gui sent: one from epic workflow "TASK-360", subtask "TASK-360.3", with the thread "w1:lead1" behind it and the text "Question: Which DB?" followed by "Question id: q1"; one from epic workflow "TASK-360" with no subtask and the thread "w1:flow1" behind it; and one from pi-gui with no thread behind it
- **THEN** they give the senders "From epic workflow TASK-360, subtask TASK-360.3", "From epic workflow TASK-360" and "From pi-gui"; the first gives the summary "Question: Which DB?" and its body still contains "Question id: q1"; and the sender thread id is "w1:lead1" for the first, "w1:flow1" for the second and absent for the third
- **AND** `readThreadMessageDetails` returns the details of each of the three unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-message.spec.ts -g "a message pi-gui sent names the app as its sender"`

## MODIFIED Requirements

### Requirement: The expanded card opens the sending thread while it exists

The header of the expanded card SHALL name the sender. When the app recorded a thread behind the message, and that thread exists and is not archived, the sender SHALL be a button that opens that thread. Otherwise it SHALL be plain text.

#### Scenario: The sender in the expanded card opens the sending thread while it exists

- **WHEN** a thread titled "[Build] TASK-147: Parser rework" in worktree A sends a thread in worktree B a message, and the user opens the receiver thread, expands the row and clicks the `thread-message-open` button
- **THEN** the selected thread is the sending thread
- **AND** after the user archives the sending thread, opens the receiver thread again and expands the row, the expanded card shows "From thread [Build] TASK-147: Parser rework" and has no `thread-message-open` button
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "the sender in the expanded card opens the sending thread while it exists"`

## REMOVED Requirements

### Requirement: A queued message from another thread shows one muted line

**Reason**: A thread message never shows in the queued message list any more (see "A thread message shows only in the transcript").

**Migration**: None. The transcript row shows the message once the thread's model takes it.

### Requirement: A long queued thread message stays inside the window

**Reason**: The queued message list no longer shows thread messages, so no queued thread row exists to truncate.

**Migration**: None. The user's own long queued messages keep the existing wrapping rule ("keeps a queued message with a huge unbroken token wrapped and the composer usable").
