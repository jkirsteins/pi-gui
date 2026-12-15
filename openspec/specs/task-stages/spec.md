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

The system SHALL name a worker thread by its role and task, and the lead thread by the task's stage and name. At done the lead's tag SHALL say how the task ended: "[Merged]" with no outcome, "[Done]" with outcome completed, and "[Closed]" with outcome closed.

#### Scenario: Worker thread name

- **WHEN** a reviewer works on the task "bump pi"
- **THEN** its thread is named "Reviewer: bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "worker threads are named by role and task"`

#### Scenario: Lead thread name

- **WHEN** the task "bump pi" is in the design stage
- **THEN** the lead thread is named "[Design] bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the lead thread is named by stage and task"`

#### Scenario: Lead name at done says how the task ended

- **WHEN** the lead name is built for the task "bump pi" at stage done with no outcome, with outcome completed, with outcome closed, and with no outcome and backlog task "TASK-9"
- **THEN** the names are "[Merged] bump pi", "[Done] bump pi", "[Closed] bump pi" and "[Merged] TASK-9: bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the lead at done is named by how the task ended"`

### Requirement: A merge-ready lead is named Ready

While a task is in the monitor stage and its pull request is ready to merge, the system SHALL name the lead thread "[Ready] <task>" instead of "[Merge] <task>". In any other stage readiness SHALL NOT affect the name.

#### Scenario: Lead name in monitor, ready and not ready

- **WHEN** the task "bump pi" is in the monitor stage, first with a ready pull request, then with one that is not ready
- **THEN** the lead thread is named "[Ready] bump pi", then "[Merge] bump pi"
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
- **THEN** the first stores ready in the task state and returns the name "[Ready] <task>"; the second stores not ready and returns "[Merge] <task>"; the third never calls `gh` and returns "[Review] <task>"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "merge readiness is refreshed only in monitor"`

#### Scenario: The extension renames the lead when its turn settles

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the monitor stage with task name "ship it", the session holds the lead role, and a fake `gh` script placed first on `PATH` prints a ready pull request; then `session_start` and `agent_settled` are fired; then the fake `gh` is switched to print a draft pull request and `agent_settled` is fired again
- **THEN** after the first `agent_settled` the session name is "[Ready] ship it"
- **AND** after the second it is "[Merge] ship it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-ready.test.ts "a lead turn settling in monitor renames the lead by readiness"`

### Requirement: Entering done stands the task down

When a lead's task enters done, the system SHALL, without any agent tool call, stop every running thread the lead started (directly or further down), complete the active scheduled tasks created by or targeting the lead or those threads, and then archive those threads, which deletes their scheduled tasks (thread-archive). The lead SHALL keep running, stay open and stay selected.

#### Scenario: Babysitter mid-run at merge

- **WHEN** a lead has started an idle implementer and a PR Babysitter that is mid-run with an active 10-minute wake-up, the lead has a scheduled task of its own with a new-thread target, the babysitter runs `git push` after the pull request is merged, and the lead then moves the task to done
- **THEN** the babysitter's push is refused, the babysitter is stopped and idle, the implementer and the babysitter are both archived, the babysitter's wake-up no longer exists, the lead's own scheduled task is completed with no next run time, the lead is not archived and is still the selected thread, and the lead's `set_stage` call reports the stage as done
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/task-done-stand-down.spec.ts -g "entering done stops and archives the task's workers and deletes their schedules"`

#### Scenario: Other threads are left alone

- **WHEN** a lead's task enters done while a thread the lead did not start is running and has an active scheduled task
- **THEN** that thread keeps running, is not archived, and its scheduled task stays active
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/task-done-stand-down.spec.ts -g "entering done leaves threads, schedules and archive state outside the task alone"`

#### Scenario: Only the lead signals done

- **WHEN** a lead's `set_stage` moves its task to done, and when a worker thread or a stage change to any other stage happens
- **THEN** the plugin sends the task-done signal with the lead's session id exactly once for the lead's move to done, and never otherwise
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/task-done.test.ts "only a lead entering done signals the app to stand the task down"`

### Requirement: A ready pull request is offered for merging

When a lead's turn settles in monitor with a UI and a ready pull request, the system SHALL show a question card whose title's first line is "PR #<number> is ready. Merge it?", with the options "Merge" and "Not yet", without waiting and without the lead being told to ask. "Merge" SHALL add a displayed `merge-approved` message naming the pull request and start a turn; "Not yet" and closing SHALL do nothing.

#### Scenario: A ready monitor lead is offered the merge card

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the monitor stage, the session holds the lead role, the context has a UI, a fake `gh` first on `PATH` prints a ready pull request numbered 21, and `agent_settled` is fired while the fake `select` never answers
- **THEN** the `agent_settled` handler returns, and `select` was called once with a title whose first line is "PR #21 is ready. Merge it?" and the options "Merge" and "Not yet"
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

### Requirement: A task can end without merging, as completed or closed

The lead SHALL be able to move a task from any stage to done without a merged pull request by calling `set_stage` with `stage: "done"`, `outcome: "completed"` or `outcome: "closed"`, and a reason. No confirm card SHALL be shown. The task then records the outcome and the reason in its task state, the lead is named "[Done] <task>" for completed and "[Closed] <task>" for closed, the reply contains the reason, and the task-done signal is sent once.

#### Scenario: Completing a task moves it to Done without a card

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the build stage with task name "look into it", the session holds the lead role, a fake `gh` first on `PATH` reports that the branch has no pull request, the fake UI records every `confirm` call, and `set_stage` is called with `stage: "done"`, `outcome: "completed"` and `reason: "root cause found"`
- **THEN** no `confirm` call was made
- **AND** the saved task state has stage done, outcome completed and reason "root cause found", the session name is "[Done] look into it", the reply contains "root cause found", and the task-done signal was emitted exactly once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "completing a task without merging moves it to done without a card"`

#### Scenario: Closing a task moves it to Done without a card

- **WHEN** the same setup is used with task name "drop it" and `set_stage` is called with `stage: "done"`, `outcome: "closed"` and `reason: "fixed elsewhere"`
- **THEN** no `confirm` call was made
- **AND** the saved task state has stage done, outcome closed and reason "fixed elsewhere", the session name is "[Closed] drop it", the reply contains "fixed elsewhere", and the task-done signal was emitted exactly once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "closing a task without merging moves it to done without a card"`

#### Scenario: A closed pull request may be left behind

- **WHEN** the same setup is used but the fake `gh` reports the branch's pull request in state CLOSED, once with `outcome: "completed"` and once, in a fresh worktree, with `outcome: "closed"`
- **THEN** the saved task state has stage done and outcome completed in the first, and stage done and outcome closed in the second
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a task whose pull request is closed can be completed or closed"`

### Requirement: Ending without merging is refused where it does not apply

The system SHALL refuse `set_stage` with an outcome and leave the task unchanged when the outcome is neither completed nor closed, when the reason is missing or blank, when `outcome` is given with a stage other than done, when the task's pull request is open or merged, or when its state cannot be read for a reason other than the branch having no pull request.

#### Scenario: Ending is refused when it does not apply

- **WHEN** `set_stage` is called with `stage: "done"` and, for each of the outcomes completed and closed, starting from the build stage each time: the fake `gh` reports an OPEN pull request; it reports a MERGED pull request; it exits non-zero with an authentication error; the reason is missing; the reason is only spaces; the stage is review instead of done; and once more with `outcome: "abandoned"` and a reason
- **THEN** each call is refused, no `confirm` call is made, no task-done signal is emitted, and the saved task state still has stage build and no outcome
- **AND** the reply for the open pull request says it must be closed first, the reply for the merged pull request says to use done without an outcome, and the reply for "abandoned" names both "completed" and "closed"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "ending without merging is refused when it does not apply"`

### Requirement: The lead can switch a finished task between endings

While a task is at done, the lead SHALL be able to change how it ended by calling `set_stage` with `stage: "done"` again: with the other outcome, which runs the same checks as ending without merging, or with no outcome, which runs the merged gate. The stored outcome and the lead's name SHALL follow, and the task-done signal SHALL NOT be sent again. A refused switch SHALL leave the outcome and name unchanged.

#### Scenario: Switching between the three endings

- **WHEN** a task "drop it" is closed with no pull request as in "Closing a task moves it to Done without a card"; then `set_stage` is called with `stage: "done"`, `outcome: "completed"` and a reason; then with `stage: "done"` and no outcome while the fake `gh` still reports no pull request; then the fake `gh` is switched to report a MERGED pull request and `set_stage` is called with `stage: "done"` and no outcome; then `set_stage` is called with `stage: "done"`, `outcome: "closed"` and a reason
- **THEN** after the second call the saved outcome is completed and the session name is "[Done] drop it"
- **AND** the third call is refused with a reply saying the pull request is not merged, the outcome stays completed and the name stays "[Done] drop it"
- **AND** after the fourth call the saved state is stage done with no outcome and the session name is "[Merged] drop it"
- **AND** the fifth call is refused with a reply saying to use done without an outcome, and the state and name are unchanged
- **AND** across all five calls the task-done signal was emitted exactly once, by the first call
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "the lead can switch a finished task between endings"`

### Requirement: An ending outcome lasts until the task moves

The system SHALL keep the completed or closed outcome in the task state across restarts, SHALL drop any other outcome value when reading the state, and SHALL remove the outcome when the task moves to any stage other than done, naming the lead by that stage again.

#### Scenario: Moving a finished task back clears the outcome

- **WHEN** a task "drop it" completed as in "Completing a task moves it to Done without a card" is moved back with `set_stage` to the design stage, and in a fresh worktree a task closed the same way is moved back to the design stage
- **THEN** in both the saved task state has stage design and no outcome, and the session name is "[Design] drop it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "moving a finished task back clears the outcome"`

#### Scenario: The outcome survives a restart

- **WHEN** a task state with stage done and outcome completed is written and read back, the same with outcome closed, and a state file with an unknown outcome value "abandoned" is read
- **THEN** the first reads back with outcome completed, the second with outcome closed, and the third with stage done and no outcome
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "the completed and closed outcomes are saved and read back"`

### Requirement: The monitor stage is labelled Merge

The system SHALL show the stage with the id `monitor` to the user as "Merge": in the lead thread title, in the "Stage: <label>" banner and in the lifecycle message. The stage id SHALL stay `monitor` in the stage list, in the task state and in the `set_stage` tool. No stage with the id `merge` SHALL exist.

#### Scenario: Merge label with the id monitor

- **WHEN** the stage list, the stage check and the stage label are read
- **THEN** the stage list is exactly discuss, design, build, pr, review, monitor, done
- **AND** `isStage("monitor")` is true and `isStage("merge")` is false
- **AND** `stageLabel("monitor")` is "Merge"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/stages.test.ts "the monitor stage is labelled Merge and keeps its id"`

### Requirement: Leaving discuss needs an understanding and a UI

In Spec and Plan tasks, a `set_stage` call that moves a task from discuss to design SHALL need an `understanding` parameter (markdown). Without it, or in a thread with no UI, the call SHALL be refused before any card and SHALL change nothing.

#### Scenario: Refused without an understanding or without a UI

- **WHEN** the lead of a task in discuss calls `set_stage` with `stage: "design"` and no `understanding`, and in a second task in discuss, in a thread with no UI, calls it with `stage: "design"` and an `understanding`
- **THEN** the first reply contains `"understanding"`, the second reply says the thread has no UI, neither call shows a card, and both task state files are unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/understanding.test.ts "leaving discuss without an understanding or without a UI is refused without a card"`

### Requirement: The user confirms the understanding on a card

When a move from discuss to design has an `understanding`, `set_stage` SHALL ask the user on a card titled "Does this capture what you want?", with the text as its body and the options "Yes, that's right" and "No, needs changes". The card SHALL NOT be marked as an `ask_user` question. Only a yes SHALL move the task to design and store the text in the task state as `understanding`, replacing any earlier one. Anything else SHALL keep the stage at discuss and store nothing.

#### Scenario: A yes moves to design and stores the summary

- **WHEN** the lead of a Spec task in discuss whose state holds an older `understanding`, and the lead of a Plan task in discuss, each call `set_stage` with `stage: "design"` and an `understanding` that contains a Mermaid block, and the user picks "Yes, that's right"
- **THEN** each call shows one card whose title's first line is "Does this capture what you want?", whose title after that line is exactly the `understanding` text, whose options are exactly "Yes, that's right" and "No, needs changes", and whose options object has no `askUser` mark; each reply says "Stage is now design"; and each task state holds stage design and the new `understanding` text
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/understanding.test.ts "a confirmed understanding moves a Spec or Plan task to design and is stored"`

#### Scenario: Anything but a yes keeps discuss

- **WHEN** the lead of a task in discuss calls `set_stage` with `stage: "design"` and an `understanding`, once with the user picking "No, needs changes" and once with the card closed without an answer, as a typed reply closes it
- **THEN** each reply says the stage stays discuss, tells the lead to act on a reply that follows, and tells it to call `set_stage` again with a revised `understanding`; and the task state file is unchanged after each call
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/understanding.test.ts "an understanding that is not confirmed keeps the task in discuss"`
