# task-stages Specification

## Purpose

Defines the stages every task passes through and how threads are named, so the current role and stage are visible in the sidebar and no stage can be skipped.

## Requirements

### Requirement: Stage order

The system SHALL move a task through the stages discuss, design, build, pr, review, monitor and done, forward one stage at a time, and SHALL allow going back to any earlier stage.

#### Scenario: Stages cannot be skipped

- **WHEN** a task in discuss is moved to build
- **THEN** the move is refused and the reply names design as the next stage
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/stages.test.ts "a task moves forward one stage at a time"`

#### Scenario: Going back is allowed

- **WHEN** a task in build is moved to design
- **THEN** the move is accepted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/stages.test.ts "a task can always go back to an earlier stage"`

### Requirement: Thread names show role and stage

The system SHALL name a worker thread by its role and task, and the lead thread by the task's stage and name.

#### Scenario: Worker thread name

- **WHEN** a reviewer works on the task "bump pi"
- **THEN** its thread is named "Reviewer: bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "worker threads are named by role and task"`

#### Scenario: Lead thread name

- **WHEN** the task "bump pi" is in the design stage
- **THEN** the lead thread is named "[Design] bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the lead thread is named by stage and task"`

### Requirement: A merge-ready lead is named Ready

While a task is in the monitor stage and its pull request is ready to merge, the system SHALL name the lead thread "[Ready] <task>" instead of "[Monitor] <task>". In any other stage readiness SHALL NOT affect the name.

#### Scenario: Lead name in monitor, ready and not ready

- **WHEN** the task "bump pi" is in the monitor stage, first with a ready pull request, then with one that is not ready
- **THEN** the lead thread is named "[Ready] bump pi", then "[Monitor] bump pi"
- **AND** a task in the review stage is named "[Review] bump pi" whatever the readiness value
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "a merge-ready lead is named Ready"`

### Requirement: Merge readiness rule

A pull request SHALL count as ready to merge when it is open, not a draft, its `mergeable` is `MERGEABLE`, and every reported check has finished as success, neutral or skipped. No reported checks counts as passed.

#### Scenario: What counts as ready to merge

- **WHEN** the readiness rule is given pull request JSON from `gh pr view --json state,isDraft,mergeable,statusCheckRollup`
- **THEN** it is ready for: open, not draft, mergeable, no checks; and open, not draft, mergeable, with one successful, one neutral and one skipped check
- **AND** it is not ready for each of: a draft; state CLOSED; state MERGED; mergeable CONFLICTING; mergeable UNKNOWN; one failing check; one check still in progress; one commit status in state PENDING; JSON that does not parse
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "pull request readiness"`

### Requirement: Merge readiness is re-checked in monitor

The system SHALL re-check readiness with `gh pr view` each time a lead turn settles in the monitor stage, SHALL treat a failed command as not ready, and SHALL NOT run the check in any other stage.

#### Scenario: Readiness is refreshed only in monitor

- **WHEN** the refresh is run with a fake command runner, once in the monitor stage with a ready pull request, once in the monitor stage with `gh` exiting non-zero, and once in the review stage
- **THEN** the first stores ready in the task state and returns the name "[Ready] <task>"; the second stores not ready and returns "[Monitor] <task>"; the third never calls `gh` and returns "[Review] <task>"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "merge readiness is refreshed only in monitor"`

#### Scenario: The extension renames the lead when its turn settles

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the monitor stage with task name "ship it", the session holds the lead role, and a fake `gh` script placed first on `PATH` prints a ready pull request; then `session_start` and `agent_settled` are fired; then the fake `gh` is switched to print a draft pull request and `agent_settled` is fired again
- **THEN** after the first `agent_settled` the session name is "[Ready] ship it"
- **AND** after the second it is "[Monitor] ship it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-ready.test.ts "a lead turn settling in monitor renames the lead by readiness"`

### Requirement: Entering done stands the task down

When a lead's task enters done, the system SHALL, without any agent tool call, stop every running thread the lead started (directly or further down), complete the active scheduled tasks created by or targeting the lead or those threads, and then archive those threads. The lead SHALL keep running, stay open and stay selected.

#### Scenario: Babysitter mid-run at merge

- **WHEN** a lead has started an idle implementer and a PR Babysitter that is mid-run with an active 10-minute wake-up, the babysitter runs `git push` after the pull request is merged, and the lead then moves the task to done
- **THEN** the babysitter's push is refused, the babysitter is stopped and idle, its wake-up is completed (not paused), the implementer and the babysitter are both archived, the lead is not archived and is still the selected thread, and the lead's `set_stage` call reports the stage as done
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/task-done-stand-down.spec.ts -g "entering done stops and archives the task's workers and completes their schedules"`

#### Scenario: Other threads are left alone

- **WHEN** a lead's task enters done while a thread the lead did not start is running and has an active scheduled task
- **THEN** that thread keeps running, is not archived, and its scheduled task stays active
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/task-done-stand-down.spec.ts -g "entering done leaves threads, schedules and archive state outside the task alone"`

#### Scenario: Only the lead signals done

- **WHEN** a lead's `set_stage` moves its task to done, and when a worker thread or a stage change to any other stage happens
- **THEN** the plugin sends the task-done signal with the lead's session id exactly once for the lead's move to done, and never otherwise
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/task-done.test.ts "only a lead entering done signals the app to stand the task down"`

### Requirement: A ready pull request is offered for merging

When a lead's turn settles in the monitor stage, the thread has a UI, and the merge readiness check finds the task's pull request ready, the system SHALL show a question card "PR #<number> is ready. Merge it?" with the options "Merge" and "Not yet", without waiting for the answer and without the lead being told to ask. "Merge" SHALL add a displayed `merge-approved` message naming the pull request and start a turn with it; "Not yet" and closing the card SHALL do nothing.

#### Scenario: A ready monitor lead is offered the merge card

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the monitor stage, the session holds the lead role, the context has a UI, a fake `gh` first on `PATH` prints a ready pull request numbered 21, and `agent_settled` is fired while the fake `select` never answers
- **THEN** the `agent_settled` handler returns, and `select` was called once with the title "PR #21 is ready. Merge it?" and the options "Merge" and "Not yet"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a ready monitor lead is offered the merge card without waiting for the answer"`

#### Scenario: No merge card when it does not apply

- **WHEN** `agent_settled` is fired for a lead in the monitor stage whose fake `gh` prints a draft pull request, for a lead in the review stage with a ready pull request, for a session holding the implementer role in the monitor stage with a ready pull request, and for a lead in the monitor stage with a ready pull request but no UI
- **THEN** `select` is never called
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "no merge card when the pull request is not ready, outside monitor, for a worker, or without a UI"`

#### Scenario: Merge approves, Not yet and closing do nothing

- **WHEN** the merge card is answered with "Merge", then offered again and answered with "Not yet", then offered again and closed without an answer
- **THEN** after "Merge" exactly one message was sent, with custom type `merge-approved`, shown in the thread, content naming "PR #21", and set to start a turn
- **AND** "Not yet" and closing sent nothing more
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "merge sends a displayed merge-approved message that starts a turn, not yet and closing send nothing"`

#### Scenario: The merge card in the app

- **WHEN** the desktop app opens a task worktree in the monitor stage with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` that prints a ready pull request numbered 21, and the user starts a lead thread
- **THEN** a card "PR #21 is ready. Merge it?" with "Merge" and "Not yet" is shown above the message box, the thread's row shows the waiting mark, and the send button reads "Send message"
- **AND** clicking "Merge" shows the `merge-approved` message in the thread and the model receives it as the next user message
- **AND** in a second run, typing a message while the card is open closes the card before the model replies, and after that reply exactly one merge card is open
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts`

### Requirement: At most one merge card, closed by a new run

The system SHALL keep at most one merge card open per thread, SHALL close it unanswered when a run starts in that thread, and SHALL offer it again the next time a lead turn settles while the pull request is ready.

#### Scenario: One card at a time, and a new run closes it

- **WHEN** the merge card is open and `agent_settled` is fired again, then `agent_start` is fired, then `agent_settled` is fired again
- **THEN** the second `agent_settled` opens no second card, `agent_start` aborts the open card's signal, and the third `agent_settled` opens a new card
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "one merge card at a time, and a new run closes it"`
