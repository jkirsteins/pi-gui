# thread-message-rows Specification

## Purpose

How the timeline and the queued message list show a message that another thread sent, so the user does not mistake it for their own chat and can expand it when they want the detail.

## Requirements

### Requirement: A message from another thread shows as a collapsed row

The timeline SHALL draw a thread message (see the thread-messages capability) as a muted, left-aligned, one-line row, not as a user bubble. The row SHALL show a chevron, the sender and the message's one-line summary. The row SHALL be collapsed whenever it is first drawn. The origin header text SHALL NOT show.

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

The header of the expanded card SHALL name the sender. While the thread named in the origin header exists and is not archived, the sender SHALL be a button that opens that thread. Otherwise it SHALL be plain text.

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

### Requirement: A queued message from another thread shows one muted line

The queued message list SHALL show a queued thread message as one muted line: the sender, then the row summary. It SHALL NOT show the origin header text or the rest of the body.

#### Scenario: A queued message from another thread shows one muted line

- **WHEN** the receiver in worktree B is running a turn whose model never answers, and a thread titled "[Build] TASK-147: Parser rework" in worktree A sends it "Queued hand-over 9T", a blank line, and "Second paragraph 9U"
- **THEN** the receiver's single `queued-composer-message` row has the class `queued-composer-message--thread`, its text starts with "From thread [Build] TASK-147: Parser rework", contains "Queued hand-over 9T", and contains neither "Second paragraph 9U" nor "[Message from project"
- **AND** the row has no Edit button
- **AND** after the user clicks Steer on that row, while the model still has not answered, the queued message list has no row, and the transcript holds no user message and no `.timeline-item__bubble` that contains "Queued hand-over 9T"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a queued message from another thread shows one muted line"`

### Requirement: A thread message starts its own turn

For the "Worked for" markers, a thread message SHALL start a new turn, as a user message does. Work that follows it SHALL count toward its turn, not the turn before it.

Why: a worker's report starts a new run in the lead, and that run must get its own marker.

#### Scenario: A message from another thread starts its own Worked for turn

- **WHEN** the unit test builds the timeline for a user message at 0 s, an assistant reply at 5 s, a thread message at 20 s, a tool call at 23 s and an assistant reply at 30 s
- **THEN** the items are, in order: the user message, the user message's turn marker, the first reply, the thread message, the tool call, the thread message's turn marker, the second reply
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/timeline-turns.spec.ts -g "a message from another thread starts its own Worked for turn"`

### Requirement: A long queued thread message stays inside the window

A queued thread message SHALL NOT make the main pane wider than the window, whatever the length of its line. The row SHALL truncate its text inside the composer. This SHALL hold with the side panel closed and with it open.

Why: a wider pane cuts off the top bar, the question card and the composer at the right edge.

#### Scenario: A long queued thread message is truncated and the main pane fits the window

- **WHEN** a thread runs a turn and a queued thread message from "Reviewer: pi-gui landing page" holds one line of about 850 characters
- **THEN** with the side panel closed, and again after the user opens the side panel, the `.main` element's `scrollWidth` is at most its `clientWidth`, and the right edges of `.topbar`, `.conversation--composer` and `.composer__surface` are at most the right edge of `.main`
- **AND** the row's `.queued-composer-message__text` element has a `scrollWidth` greater than its `clientWidth`, and its right edge is at most the left edge of the row's `.queued-composer-message__actions` element
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/queued-messages.spec.ts -g "a long queued thread message is truncated and the main pane fits the window"`
