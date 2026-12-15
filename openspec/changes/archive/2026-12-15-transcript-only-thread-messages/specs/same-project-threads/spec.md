## ADDED Requirements

### Requirement: A message from a sibling worktree is labelled with the sending thread

Such a message SHALL start with the app-written origin header extended with ` titled "<sender title>"`. The receiver's timeline SHALL show "From thread <sender title>" instead, and the receiver SHALL be able to reply to the header's thread id.

Why: the receiver must know the message came from another thread, not the user, and which task sent it. Extending the one header keeps one parser and one label.

#### Scenario: The receiver sees the sending thread's title and can reply

- **WHEN** a thread titled "[Build] TASK-147: Parser rework" in worktree A messages a thread in worktree B
- **THEN** the receiver's model receives a user message starting with `[Message from project "<project>" in thread "<A workspaceId>:<A sessionId>" titled "[Build] TASK-147: Parser rework"]`, the receiver's timeline shows "From thread [Build] TASK-147: Parser rework" and not the header text, and a `send_message_to_thread` from the receiver to the thread id in that header has no error and shows "From thread <receiver title>" in the sender's timeline
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "the receiver sees the sending thread's title and can reply"`

#### Scenario: The header round-trips with and without a title

- **WHEN** the unit test formats an origin with a title and one without, and parses both, and parses an old header written without a title
- **THEN** each parse returns the project, thread id, title (absent when none was given) and body it was formatted with, also for a title that holds a double quote, a backslash and a newline, and the header without a title is exactly the text cross-project messages carry today
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-message.spec.ts -g "origin header round-trips with and without a title"`

## MODIFIED Requirements

### Requirement: send_message_to_thread delivers to a sibling worktree in the background

`send_message_to_thread` SHALL deliver to a thread in another worktree of the caller's project, named by its listed id, through the background delivery that messages to other projects use, leaving the receiver's composer draft and queued messages as they were.

Why: leads of parallel tasks must hand work to each other directly, not through backlog documents. The receiver may be a thread the user is typing in, and the background path never touches its draft.

#### Scenario: A message reaches a thread in a sibling worktree and keeps its draft

- **WHEN** the receiver thread in worktree B has the draft "Half-typed note 3K" in its composer, and the caller's agent in worktree A lists threads and calls `send_message_to_thread` with the receiver's listed id and the message "Please take over the parser work."
- **THEN** the tool result has no error, the receiver's model receives a user message ending with "Please take over the parser work.", the receiver's transcript shows that text, and the receiver's composer still holds "Half-typed note 3K"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a message reaches a thread in a sibling worktree and keeps its draft"`

#### Scenario: A message to a running sibling leaves its queued edit alone

- **WHEN** the receiver in worktree B is running a turn whose model never answers, the user has queued "Queued note 2W" in it, clicked Edit on that queued row and changed the composer text to "Queued note 2W edited" without saving, and then a thread in worktree A sends the receiver "Hand-over 6R"
- **THEN** the tool result's status is "queued", `queued-composer-editing` is still visible, the receiver's composer still holds "Queued note 2W edited", and the queued message list has exactly one row, the row being edited, which still reads "Queued note 2W"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a message to a running sibling leaves its queued edit alone"`

## REMOVED Requirements

### Requirement: A message from a sibling worktree names the sending thread

**Reason**: Its scenario "A queued message from a sibling worktree shows the sending thread" checks a queued row, and thread messages no longer show in the queued message list. The rest of the requirement continues unchanged as "A message from a sibling worktree is labelled with the sending thread", without the queued row.

**Migration**: None. The transcript row names the sending thread (see thread-message-rows).
