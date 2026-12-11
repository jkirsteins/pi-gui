# task-archive Specification

## Purpose

Defines how a finished task is closed: its lead thread offers to archive the task once, and the app archives the lead and every thread it started when the user accepts.

## Requirements

### Requirement: A finished task offers to be archived

When a lead thread's run settles unstopped while its task is at Done, whichever way it ended (merged, completed or closed), the lifecycle plugin SHALL itself show a card in that thread asking "Task done. Archive this thread?" with the options "Archive task" and "Keep open", without keeping the run going. The open card SHALL NOT put the waiting mark on the lead's row. This card SHALL be the only question the user is asked when a task ends.

#### Scenario: Card after the lead's turn at Done

- **WHEN** the user sends a message to a lead thread in a task worktree whose task is at Done, and the lead's reply finishes
- **THEN** a question card "Task done. Archive this thread?" with the buttons "Archive task" and "Keep open" is shown above the lead's message box, the lead's row does not have `data-sidebar-indicator="waiting"`, and the send button reads "Send message", not "Stop run"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "a finished task's lead offers to archive the task"`

#### Scenario: Card after the lead's turn at Done for a closed task

- **WHEN** the user sends a message to a lead thread in a task worktree whose task state is stage done with outcome closed, and the lead's reply finishes
- **THEN** the same question card with the buttons "Archive task" and "Keep open" is shown above the lead's message box, the lead's row shows a `.session-row__stage--closed` badge reading "Closed", the row does not have `data-sidebar-indicator="waiting"`, and the send button reads "Send message"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "a closed task's lead offers to archive the task"`

#### Scenario: The offer rule counts a closed task as Done

- **WHEN** the offer rule is given a lead thread whose task state is stage done with outcome closed, once as is and once with the archive offer marked kept
- **THEN** the first is offered the archive and the second is not
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "a lead whose task was closed without merging is offered the archive"`

#### Scenario: The offer rule counts a completed task as Done

- **WHEN** the offer rule is given a lead thread whose task state is stage done with outcome completed, once as is and once with the archive offer marked kept
- **THEN** the first is offered the archive and the second is not
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "a lead whose task was completed without merging is offered the archive"`

### Requirement: The archive offer is made only where it applies

The lifecycle plugin SHALL NOT show the archive card in a worker thread, in a thread outside the task lifecycle, in the lead of an epic workflow subtask (a lead with the flag `pi-gui-workflow-lead` set), before the task is at Done, after a run the user stopped, in a thread that cannot show cards, or while the same thread already has the archive card open.

#### Scenario: Only a lead at Done is offered

- **WHEN** a run settles in a lead thread at each stage from discuss to monitor, in a worker thread at Done, in a thread whose brief could not be read, in a thread outside a task worktree, and in a lead at Done with the flag `pi-gui-workflow-lead` set to "wf-1"
- **THEN** none of them is offered the archive, and a lead thread at Done without that flag is
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "only a lead whose task is at Done is offered the archive"`

#### Scenario: Stopped run or no window

- **WHEN** a lead at Done has its run stopped by the user, or runs in a thread that cannot show cards
- **THEN** no archive offer is made
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "a stopped run or a thread without cards gets no archive offer"`

#### Scenario: One card at a time

- **WHEN** a lead at Done already has the archive card open and another of its runs settles
- **THEN** no second archive offer is made
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "no second archive offer while one is open"`

### Requirement: Accepting archives the whole task

When the user picks "Archive task", the app SHALL archive the lead thread and every thread it started, directly or through its children, with the same result as choosing Archive for the lead in the sidebar: the threads keep their history, leave the sidebar's open list, and the window showing the lead shows the New thread screen. No archived thread SHALL be left running or with an open question.

#### Scenario: Archive task

- **WHEN** a lead at Done that started a worker thread shows the archive card, and the user clicks "Archive task"
- **THEN** the lead and the worker are both archived, the window's active view is the New thread screen, neither thread is running, and no thread has an open question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "archive task archives the lead and its workers and shows New thread"`

### Requirement: Keep open is remembered, dismiss is not

When the user picks "Keep open", the plugin SHALL archive nothing, SHALL record the choice in the task's state, and SHALL NOT show the archive card for that task again. When the card is closed without an option (Dismiss, a stop, or the app closing it), the plugin SHALL archive nothing and record nothing, so the card is shown again after the lead's next settled run.

#### Scenario: Keep open

- **WHEN** the user clicks "Keep open" on the archive card, then sends the lead another message and its reply finishes
- **THEN** no thread is archived, the task's state file records that the task is kept open, and no archive card is shown after the second reply
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "keep open is remembered and the card is not shown again"`

#### Scenario: Dismiss

- **WHEN** the user clicks Dismiss on the archive card, then sends the lead another message and its reply finishes
- **THEN** no thread is archived, the task's state file does not record the task as kept open, and the archive card is shown again after the second reply
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "dismissing the archive card offers it again after the next reply"`

### Requirement: A plugin can archive only its own thread

The app SHALL let an extension running in a thread ask for that thread to be archived by emitting the `pi-gui:archive-task` event on the extension event bus with that thread's session id. The app SHALL archive it the same way as the sidebar's Archive, and SHALL ignore a request whose session id is missing or is not the id of the thread the extension runs in.

#### Scenario: Request from the thread itself and from elsewhere

- **WHEN** the event is emitted in a thread once with that thread's own session id, once with another thread's session id, and once without a session id
- **THEN** only the first request archives a thread, and the thread archived is the one the extension runs in
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-task-request.spec.ts -g "an archive request archives only the thread that sent it"`
