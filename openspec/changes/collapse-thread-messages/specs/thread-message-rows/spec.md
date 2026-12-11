## ADDED Requirements

### Requirement: A message from another thread shows as a collapsed row

The timeline SHALL draw a user message that starts with the app-written origin header as a muted, left-aligned, one-line row, not as a user bubble. The row SHALL show a chevron, the sender and the message's one-line summary. The row SHALL be collapsed whenever it is first drawn. The header text itself SHALL NOT show.

Why: the user must not see other threads' messages as their own chat, and these messages are noise until the user wants them.

#### Scenario: A message from another thread is a collapsed row, not a user bubble

- **WHEN** a thread titled "[Build] TASK-147: Parser rework" in worktree A sends a thread in worktree B the message "Please take over 4K", a blank line, and "Details line 4L", and the user opens the receiver thread
- **THEN** the receiver's transcript holds exactly one `thread-message-row` element, with `aria-expanded="false"` on its `thread-message-toggle` button, its `message-project-origin` element reads "From thread [Build] TASK-147: Parser rework" and its `thread-message-preview` element reads "Please take over 4K"
- **AND** the transcript shows no "Details line 4L", no "[Message from project" and no `.timeline-item__bubble` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a message from another thread is a collapsed row, not a user bubble"`

### Requirement: A click on the row shows the full message

A click on a collapsed row SHALL expand it. The expanded row SHALL keep its header line and show the full message below it in a quiet card, rendered as markdown like other messages. A second click SHALL collapse it again. The expand state SHALL NOT be saved.

#### Scenario: Clicking the row shows the full message as markdown

- **WHEN** a thread in worktree A sends a thread in worktree B the message "Please take over 4K", a blank line, and "Details **bold 4M** line", and the user opens the receiver thread and clicks its `thread-message-toggle` button
- **THEN** the button has `aria-expanded="true"`, and the `thread-message-body` element is visible and shows "Please take over 4K" and "bold 4M" inside a `strong` element
- **AND** after a second click the button has `aria-expanded="false"` and the transcript has no `thread-message-body` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "clicking the row shows the full message as markdown"`

### Requirement: The expanded card opens the sending thread while it exists

The header of the expanded card SHALL name the sender. While the thread named in the origin header exists and is not archived, the sender SHALL be a button that opens that thread. Otherwise it SHALL be plain text.

#### Scenario: The sender in the expanded card opens the sending thread while it exists

- **WHEN** a thread titled "[Build] TASK-147: Parser rework" in worktree A sends a thread in worktree B a message, and the user opens the receiver thread, expands the row and clicks the `thread-message-open` button
- **THEN** the selected thread is the sending thread
- **AND** after the user archives the sending thread, opens the receiver thread again and expands the row, the expanded card shows "From thread [Build] TASK-147: Parser rework" and has no `thread-message-open` button
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "the sender in the expanded card opens the sending thread while it exists"`

### Requirement: The row summary names the sender and the first line

The sender SHALL read "From thread <title>" when the origin header has a title, and "From project <project>" when it has none. The summary SHALL be the first non-blank line of the body, trimmed. For a body that starts with `[Worker run ended]` the summary SHALL be "Run ended: <status>", where the status is taken from the first `Status: <status>` line of the body.

#### Scenario: The row summary names the sender and the first line

- **WHEN** the unit test builds the row summary for a message with a title whose body is a blank line, "  First line  " and "Second line", for a message without a title from project "beta", and for a message with the title "Worker 2" whose body is a "Worker run ended" notice with `Status: failed` and a final reply that holds the line `Status: completed`
- **THEN** the first gives the sender "From thread <title>" and the summary "First line", the second gives the sender "From project beta", and the third gives the sender "From thread Worker 2" and the summary "Run ended: failed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-message.spec.ts -g "the row summary names the sender and the first line"`

### Requirement: A queued message from another thread shows one muted line

The queued message list SHALL show a queued message that starts with the origin header as one muted line: the sender, then the row summary. It SHALL NOT show the header text or the rest of the body.

#### Scenario: A queued message from another thread shows one muted line

- **WHEN** the receiver in worktree B is running a turn whose model never answers, and a thread titled "[Build] TASK-147: Parser rework" in worktree A sends it "Queued hand-over 9T", a blank line, and "Second paragraph 9U"
- **THEN** the receiver's single `queued-composer-message` row has the class `queued-composer-message--thread`, its text starts with "From thread [Build] TASK-147: Parser rework", contains "Queued hand-over 9T", and contains neither "Second paragraph 9U" nor "[Message from project"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a queued message from another thread shows one muted line"`
