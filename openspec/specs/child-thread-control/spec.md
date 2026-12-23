# child-thread-control Specification

## Purpose

Gives a parent thread direct control over a child that must not keep working: stopping it outright, or getting a message to it before its current run ends.

## Requirements

### Requirement: A parent can stop a running direct child

The system SHALL provide an agent tool `stop_child_thread` that takes a direct child's thread id and a reason. It SHALL end the child's run, close the child's open questions, drop its queued messages, and leave it idle, so that `archive_child_threads` can archive it in the same parent turn. When a run is stopped, the app SHALL hear that the thread is idle only after every update the stopped run sent before, so no older update shows the thread running again.

#### Scenario: Stop mid-tool-call, then archive

- **WHEN** a parent calls `stop_child_thread` for its child while the child is inside a tool call and has a queued follow-up, and then calls `archive_child_threads` for it in the same turn
- **THEN** the child's run ends, the queued follow-up is never delivered, the child is idle, and the archive call reports it archived rather than skipped
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "a parent stops a child mid-tool-call and then archives it" --repeat-each=5 --workers=3`

#### Scenario: Not a direct child

- **WHEN** a thread calls `stop_child_thread` with the id of a thread that is not its direct child (a grandchild, a sibling, or an unknown id)
- **THEN** the call fails with an error saying only direct child threads can be stopped, and that thread keeps running
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "stopping a thread that is not a direct child is refused"`

#### Scenario: A stopped run's earlier updates never reach the app after its idle update

- **WHEN** a driver session's run is streaming a reply, the app's listener holds one "running" update so the updates after it wait, the run is stopped, and the hold is released 50 ms later
- **THEN** the stop returns only after the app has received an "idle" update, and that is the last update it has received
- **AND** in the next 200 ms the app receives no "running" update after that first "idle" one
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter @pi-gui/pi-sdk-driver run build && node --test packages/pi-sdk-driver/test/stop-after-lagging-events.test.mts'`

### Requirement: A stopped child's transcript says who stopped it

The system SHALL add a visible note to the stopped child's transcript naming the parent thread and the reason, without starting a new run in the child.

#### Scenario: Note in the child

- **WHEN** a parent stops its child with the reason "PR merged"
- **THEN** the child's transcript shows a note that its parent stopped it, with the parent's title and "PR merged", and the child stays idle
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "the stopped child's transcript says its parent stopped it"`

### Requirement: A parent can archive any idle direct child

The agent tool `archive_child_threads` SHALL archive each given thread that is an idle direct child of the calling thread, whatever its last run outcome: completed, failed, stopped or incomplete. Idle means the child is not running, has no queued messages, and has started its work.

#### Scenario: Failed idle child

- **WHEN** a parent calls `archive_child_threads` for its direct child whose last run failed and that is not running and has no queued messages
- **THEN** the child is archived and the result lists it as archived, not skipped
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a failed idle child is archived"`

#### Scenario: Driver accepts a failed session with nothing in flight

- **WHEN** the driver's idle archive runs for a session whose status is failed and that has no run, queue, pending start or open dialog
- **THEN** the session is archived and a session update is emitted
- **Verified by:** `pnpm build:shared && cd packages/pi-sdk-driver && node --test-reporter=tap --test-name-pattern "idle archive takes a failed session with nothing in flight" test/archive-session-if-idle.test.mts | grep -x "# pass 1"`

#### Scenario: Stopped idle child without a prior stop_child_thread

- **WHEN** a parent calls `archive_child_threads` for its idle direct child whose last run was stopped by the user, and the parent never called `stop_child_thread` for it
- **THEN** the child is archived
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a stopped idle child is archived without stop_child_thread"`

#### Scenario: Driver ignores a stopped-run mark

- **WHEN** the driver's idle archive runs for an idle session whose newest reply the catalog marks as stopped
- **THEN** the session is archived
- **Verified by:** `pnpm build:shared && cd packages/pi-sdk-driver && node --test-reporter=tap --test-name-pattern "idle archive takes a session whose newest reply a Stop marked" test/archive-session-if-idle.test.mts | grep -x "# pass 1"`

#### Scenario: Incomplete idle child

- **WHEN** a parent calls `archive_child_threads` for its idle direct child whose last turn did not end with a reply
- **THEN** the child is archived
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "an incomplete idle child is archived"`

### Requirement: The archive tool skips children that are not idle

The tool SHALL skip, with a reason and without archiving, a child that is running, has queued messages, has not started its work, is already archived, or has its own unarchived child threads, and any thread that is not a direct child of the caller.

#### Scenario: Running child

- **WHEN** a parent calls `archive_child_threads` for its direct child that is running
- **THEN** the child is skipped with the reason "Child thread is running or has queued messages; it was not archived." and no archive is written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a running child is refused"`

#### Scenario: Child with queued messages

- **WHEN** a parent calls `archive_child_threads` for its direct child that is not running but has a queued message
- **THEN** the child is skipped with the reason "Child thread is running or has queued messages; it was not archived." and no archive is written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a child with queued messages is refused"`

#### Scenario: Child that has not started

- **WHEN** a parent calls `archive_child_threads` for its direct child that is idle but has no worker response yet
- **THEN** the child is skipped with the reason "Child thread has not started its work; it was not archived." and no archive is written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a child that has not started is refused"`

#### Scenario: Already archived child

- **WHEN** a parent calls `archive_child_threads` for its direct child and the user archives that child while the tool opens it
- **THEN** the child is skipped with the reason "Child thread is already archived." and no second archive is written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a child the user archived while it opened is not archived again"`

#### Scenario: Child with its own unarchived children

- **WHEN** a parent calls `archive_child_threads` for its direct child and the user restores that child's archived child while the tool opens it
- **THEN** the child is skipped with the reason "This child has its own unarchived child threads." and no archive is written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a grandchild restored while the child opens keeps the child unarchived"`

### Requirement: Idleness holds at the moment of the archive write

A child that starts a turn or gets a queued message after the tool checked it SHALL be skipped, not archived.

#### Scenario: Child starts a turn between check and write

- **WHEN** a parent calls `archive_child_threads` for an idle direct child, and the child starts a turn after the app's check but before the driver's write
- **THEN** the child is skipped with the driver's reason that the thread is running, waiting, or has queued messages, and it is not archived
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a child that starts a turn before the write is refused"`

#### Scenario: Driver refuses work in flight at the write

- **WHEN** the driver's idle archive starts for an idle session and a prompt starts before its checks run
- **THEN** the archive is refused and nothing is written
- **Verified by:** `pnpm build:shared && cd packages/pi-sdk-driver && node --test-reporter=tap --test-name-pattern "idle archive checks after awaiting session loading, not an earlier idle snapshot" test/archive-session-if-idle.test.mts | grep -x "# pass 1"`

### Requirement: The running app archives idle children of any outcome

In the running desktop app, `archive_child_threads` SHALL archive completed, incomplete and stopped idle children alike, and SHALL leave the user's selection, transcript and drafts unchanged.

#### Scenario: Idle children of any outcome in the running app

- **WHEN** in the running desktop app a parent calls `archive_child_threads` for a completed child, an incomplete child, a stopped child, a thread that is not its direct child, and itself
- **THEN** the completed, incomplete and stopped children are archived, the other two are skipped as not direct children, and the user's selection, transcript and drafts are unchanged
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-hierarchy-archive.spec.ts -g "the archive tool archives idle own children of any outcome"`

### Requirement: The archive tool describes idle children, not completed ones

The `archive_child_threads` tool's label, description, prompt snippet, guidelines and `thread_ids` description SHALL say the tool archives idle children and SHALL NOT say "completed". The guideline that the tool is used only after the user explicitly asks SHALL stay.

#### Scenario: Tool text

- **WHEN** the orchestration tools are created
- **THEN** the `archive_child_threads` label and description contain "idle", none of its label, description, snippet, guidelines or `thread_ids` description contain "completed", and one guideline still says to archive only after the user explicitly asks
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "the archive tool text says idle, not completed"`

### Requirement: The stop tool says an idle child needs no stop before archiving

The `stop_child_thread` guidelines SHALL keep the rule that the tool is used only when a child's work must end now, SHALL say "An idle child needs no stop before archive_child_threads.", and SHALL NOT say that stopping makes, or does not make, a child eligible for archiving.

#### Scenario: Stop tool text

- **WHEN** the orchestration tools are created
- **THEN** a `stop_child_thread` guideline still says to use it only when a child's work must end now, a `stop_child_thread` guideline contains "An idle child needs no stop before archive_child_threads.", and no `stop_child_thread` guideline contains "eligible"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "the stop tool says an idle child needs no stop before archiving"`

### Requirement: A message reaches a running thread before its run ends

For a running recipient, every `send_message_to_thread` message SHALL be delivered after the recipient's current tool calls finish and before its next model call, instead of after its run ends. The tool SHALL have no `urgent` option, and its texts SHALL not mention one.

Why: every message from another thread now steers, so a separate urgent option has nothing left to do.

#### Scenario: A message reaches a busy child before its run ends

- **WHEN** a parent sends a message, with no `urgent` option, to a child whose run is inside a long tool call and would make further model calls afterwards
- **THEN** the child's next model call already includes the message, before the child's run ends
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "a message reaches a running child before its run ends"`

#### Scenario: send_message_to_thread offers no urgent option

- **WHEN** the unit test reads the `send_message_to_thread` tool definition
- **THEN** its parameters have no `urgent` property, and its description, prompt snippet and prompt guidelines do not contain the word "urgent" in any case
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/tool-input-validation.spec.ts -g "send_message_to_thread offers no urgent option"`

### Requirement: The archive tool archives a workflow child with its whole tree

When `archive_child_threads` archives a direct child that is an epic workflow thread, it SHALL also archive the workflow's unarchived subtask leads and their unarchived descendants, through the idle archive. If any of them is busy, the tool SHALL archive none of them and SHALL skip the workflow thread with a reason that names the busy thread.

#### Scenario: An idle workflow child is archived with its leads and their workers

- **WHEN** a parent calls `archive_child_threads` for its idle direct child F, and F runs a workflow with an idle lead L1 that has an idle designer D1, an idle lead L2 with no workers, and an already archived lead L3
- **THEN** the result lists F as archived, the idle archive writes go to D1, L1, L2 and F in that order, L3 gets no write, the owned worktrees of D1, L1, L2 and F are retired, and the scheduled tasks of D1, L1, L2 and F are deleted
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "an idle workflow child is archived with its leads and their workers"`

#### Scenario: A workflow child with a busy thread in its tree is skipped whole

- **WHEN** a parent calls `archive_child_threads` for its idle direct child F, and F runs a workflow with an idle lead L1 whose designer "Designer: Add a page" is running
- **THEN** F is skipped with the reason `Subtask thread "Designer: Add a page" is running or has queued messages; nothing in the workflow was archived.`, and no archive is written for F, L1 or the designer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a workflow child with a busy thread in its tree is skipped whole"`
