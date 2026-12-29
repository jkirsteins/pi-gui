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

A pull request SHALL count as ready to merge when it is open, not a draft, and every required check has finished as success, neutral or skipped. Optional checks, `mergeable` and `mergeStateStatus` SHALL NOT change the result. With no required check the checks count as passed. When the answer cannot be read, the pull request SHALL NOT be ready. The merge queue, the ready state and the waiting-on-CI mark SHALL use this one rule.

#### Scenario: What counts as ready to merge

- **WHEN** the readiness rule is given the checks answer for a pull request (`gh api graphql`: state, draft, mergeable, the base branch's required checks, and the head commit's checks with `isRequired`)
- **THEN** it is ready for an open pull request that is not a draft with: no required check and no check; no required check and one failed commit status; no required check and one check in progress; one successful, one neutral and one skipped required check; a passed required check with a failed and a running optional check; and a passed required check with mergeable CONFLICTING, UNKNOWN or absent
- **AND** it is not ready for each of: a draft; state CLOSED; state MERGED; one failed required check; one required check still in progress; one required commit status in state PENDING; JSON that does not parse; an answer with no pull request; an open pull request with no base branch
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "pull request readiness"`

### Requirement: Merge readiness is re-checked in monitor

The system SHALL find the pull request with `gh pr view` and read its required checks with one `gh api graphql` query, each time a lead turn settles in the monitor stage. It SHALL treat a failed command as not ready. When only the query fails, a pull request that `gh pr view` shows open and not a draft SHALL still count as open, so an approved merge can join the merge queue. The system SHALL NOT run the check in any other stage.

#### Scenario: Readiness is refreshed only in monitor

- **WHEN** the refresh is run with a fake command runner, once in the monitor stage with a ready pull request, once in the monitor stage with `gh` exiting non-zero, once in the monitor stage with only the query exiting non-zero, and once in the review stage
- **THEN** the first stores ready in the task state, returns the name "[Ready] <task>", and called `gh api graphql` once with the pull request's owner, name and number; the second stores not ready and returns "[Merge] <task>"; the third does the same and returns `open` true; the fourth never calls `gh` and returns "[Review] <task>"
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
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/task-done-stand-down.spec.ts -g "entering done stops and archives the task's workers and deletes their schedules" --repeat-each=5 --workers=3`

#### Scenario: Other threads are left alone

- **WHEN** a lead's task enters done while a thread the lead did not start is running and has an active scheduled task
- **THEN** that thread keeps running, is not archived, and its scheduled task stays active
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/task-done-stand-down.spec.ts -g "entering done leaves threads, schedules and archive state outside the task alone" --repeat-each=5 --workers=3`

#### Scenario: Only the lead signals done

- **WHEN** a lead's `set_stage` moves its task to done, and when a worker thread or a stage change to any other stage happens
- **THEN** the plugin sends the task-done signal with the lead's session id exactly once for the lead's move to done, and never otherwise
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/task-done.test.ts "only a lead entering done signals the app to stand the task down"`

### Requirement: At most one merge card, closed by a new run

The system SHALL keep at most one merge card open per thread, SHALL close it unanswered when a run starts in that thread, and SHALL offer it again the next time a lead turn settles while the pull request is ready and the task state records no merge approval for its number.

#### Scenario: One card at a time, and a new run closes it

- **WHEN** the merge card is open and `agent_settled` is fired again, then `agent_start` is fired, then `agent_settled` is fired again
- **THEN** the second `agent_settled` opens no second card, `agent_start` aborts the open card's signal, and the third `agent_settled` opens a new card
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "one merge card at a time, and a new run closes it"`

### Requirement: Ending without merging is refused where it does not apply

The system SHALL refuse `set_stage` with an outcome and leave the task unchanged when the outcome is neither completed nor closed, when the reason is missing or blank, when `outcome` is given with a stage other than done, when the task's pull request is open or merged, or when its state cannot be read for a reason other than the branch having no pull request.

#### Scenario: Ending is refused when it does not apply

- **WHEN** `set_stage` is called with `stage: "done"` and, for each of the outcomes completed and closed, starting from the build stage each time: the fake `gh` reports an OPEN pull request; it reports a MERGED pull request; it exits non-zero with an authentication error; the reason is missing; the reason is only spaces; the stage is review instead of done; and once more with `outcome: "abandoned"` and a reason
- **THEN** each call is refused, no `confirm` call is made, no task-done signal is emitted, and the saved task state still has stage build and no outcome
- **AND** the reply for the open pull request says it must be closed first, the reply for the merged pull request says to use done without an outcome, and the reply for "abandoned" names both "completed" and "closed"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "ending without merging is refused when it does not apply"`

### Requirement: The lead can switch a finished task between endings

While a task is at done, the lead SHALL be able to change how it ended with `set_stage` and `stage: "done"`: with the other outcome, which runs the ending checks, or with no outcome, which runs the merged gate. After the checks, the card "Change how <task> ended?" asks with the one option "Change ending"; a call that keeps the ending needs no card. The outcome and the name SHALL follow, with no second task-done signal. A refused switch changes nothing and shows no card.

#### Scenario: Switching between the three endings

- **WHEN** a task "drop it" is closed with no pull request as in "Closing a task moves it to Done after the user approves", and the fake UI answers each later card with "Change ending"; then `set_stage` is called with `stage: "done"`, `outcome: "completed"` and a reason; then with `stage: "done"` and no outcome while the fake `gh` still reports no pull request; then the fake `gh` is switched to report a MERGED pull request and `set_stage` is called with `stage: "done"` and no outcome; then `set_stage` is called with `stage: "done"`, `outcome: "closed"` and a reason; then with `stage: "done"`, no outcome and `summary: "New recap."`
- **THEN** after the second call the saved outcome is completed and the session name is "[Done] drop it"
- **AND** the third call is refused with a reply saying the pull request is not merged, the outcome stays completed and the name stays "[Done] drop it"
- **AND** after the fourth call the saved state is stage done with no outcome and the session name is "[Merged] drop it"
- **AND** the fifth call is refused with a reply saying to use done without an outcome, and the state and name are unchanged
- **AND** after the sixth call the saved summary is "New recap."
- **AND** `select` was called exactly three times: by the first call with the options "Done and archive" and "Done, keep open", and by the second and fourth calls with a title whose first line is "Change how drop it ended?" and the options exactly `["Change ending"]`
- **AND** across all six calls the task-done signal was emitted exactly once, by the first call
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

A `set_stage` call that moves a task from discuss to design SHALL need an `understanding` parameter (markdown). Without it, or in a thread with no UI, the call SHALL be refused before any card and SHALL change nothing.

#### Scenario: Refused without an understanding or without a UI

- **WHEN** the lead of a task in discuss calls `set_stage` with `stage: "design"` and no `understanding`, and in a second task in discuss, in a thread with no UI, calls it with `stage: "design"` and an `understanding`
- **THEN** the first reply contains `"understanding"`, the second reply says the thread has no UI, neither call shows a card, and both task state files are unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/understanding.test.ts "leaving discuss without an understanding or without a UI is refused without a card"`

### Requirement: The user confirms the understanding on a card

When a move from discuss to design has an `understanding`, `set_stage` SHALL ask the user on a card titled "Does this capture what you want?", with the text as its body and the options "Yes, that's right" and "No, needs changes". The card SHALL NOT be marked as an `ask_user` question. Only a yes SHALL move the task to design and store the text in the task state as `understanding`, replacing any earlier one. Anything else SHALL keep the stage at discuss and store nothing.

#### Scenario: A yes moves to design and stores the summary

- **WHEN** the lead of a task in discuss whose state holds an older `understanding`, and the lead of a task in discuss with no `understanding`, each call `set_stage` with `stage: "design"` and an `understanding` that contains a Mermaid block, and the user picks "Yes, that's right"
- **THEN** each call shows one card whose title's first line is "Does this capture what you want?", whose title after that line is exactly the `understanding` text, whose options are exactly "Yes, that's right" and "No, needs changes", and whose options object has no `askUser` mark; each reply says "Stage is now design"; and each task state holds stage design and the new `understanding` text
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/understanding.test.ts "a confirmed understanding moves a task to design and is stored"`

#### Scenario: Anything but a yes keeps discuss

- **WHEN** the lead of a task in discuss calls `set_stage` with `stage: "design"` and an `understanding`, once with the user picking "No, needs changes" and once with the card closed without an answer, as a typed reply closes it
- **THEN** each reply says the stage stays discuss, tells the lead to act on a reply that follows, and tells it to call `set_stage` again with a revised `understanding`; and the task state file is unchanged after each call
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/understanding.test.ts "an understanding that is not confirmed keeps the task in discuss"`

### Requirement: Done needs the user's approval

A lead's `set_stage` with `stage: "done"` SHALL be only a proposal. After the gates pass, the plugin SHALL show a Done card, wait, and move the task to done only when the user sends one of its options. When the card closes without an option, as with a reply of text alone, the plugin SHALL write nothing and send no task-done signal, and SHALL reply that the user did not approve. A message from another thread SHALL NOT approve Done.

#### Scenario: A closed card approves nothing

- **WHEN** a lead at stage monitor whose fake `gh` reports pull request #21 as MERGED calls `set_stage` with `stage: "done"` and a summary, and the fake `select` closes the Done card without an option
- **AND** in a fresh worktree a lead at stage build whose fake `gh` reports no pull request calls `set_stage` with `stage: "done"`, `outcome: "completed"`, a reason and a summary, and the card is closed the same way
- **THEN** in both, the saved task state is the same as before the call, the session name is unchanged, no task-done signal was emitted, and the reply contains "did not approve"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a closed Done card approves nothing"`

### Requirement: The Done card names the ending and carries the archive choice

The Done card's first title line SHALL be "PR #<number> merged. Mark <task> done?" for a merged pull request, "End <task> as completed?" or "Close <task>?" for an outcome, and "Change how <task> ended?" for a task at done that changes its ending. A lead's options SHALL be "Done and archive" and "Done, keep open". After "Done and archive" the plugin SHALL emit `pi-gui:archive-task` once, when the run that applied Done settles unstopped. No other option archives or asks again.

#### Scenario: A merged pull request without a recorded approval shows the Done card

- **WHEN** the lifecycle extension is loaded with a fake `pi` whose event bus delivers emitted events to listeners, in a temporary git task worktree at stage monitor with task name "ship it", the session id is "s" and holds the lead role, the bus got `pi-gui:pull-requests` for "s" with number 9 at "https://github.com/o/r/pull/9" and number 21 at "https://github.com/o/r/pull/21", a fake `gh` first on `PATH` reports the branch's pull request #21 as MERGED, `set_stage` is called with `stage: "done"` and `summary: "Ships it."`, the fake `select` answers "Done and archive", and then `agent_settled` is fired twice
- **AND** the same is done in a fresh worktree with the answer "Done, keep open"
- **THEN** in both, `select` was called exactly once, during `set_stage`, with a title whose first line is "PR #21 merged. Mark ship it done?" and whose rest, trimmed, is exactly `[#21](https://github.com/o/r/pull/21)`, a blank line and `Ships it.`, and with the options "Done and archive" and "Done, keep open"; and the saved stage is done
- **AND** in the first, `pi-gui:archive-task` was emitted exactly once, with session id "s", after the first `agent_settled` and not during `set_stage`
- **AND** in the second, `pi-gui:archive-task` was never emitted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a merged pull request without a recorded approval shows the Done card"`

### Requirement: A Merge choice or the workflow's merge approves Done for its pull request

A merged ending SHALL apply with no card when the task state records a merge approval for the number of the branch's merged pull request. The merge card's Merge options record one, and the epic workflow's automatic join of the merge queue records one without archive. Another number SHALL NOT count. Applying Done SHALL clear it, and one that chose to archive archives like "Done and archive". A lead with the flag `pi-gui-workflow-lead` SHALL get only "Mark done" on a Done card.

#### Scenario: A Merge choice on the merge card approves Done for that pull request

- **WHEN** a lead at stage monitor is offered the merge card for ready PR #21 and it is answered "Merge and archive"; then the fake `gh` reports #21 as OPEN and `set_stage` is called with `stage: "done"` and a summary; then the fake `gh` reports #21 as MERGED and `set_stage` is called the same way; then `agent_settled` is fired
- **AND** in a fresh worktree the merge card for #21 is answered "Merge, keep open", and then the fake `gh` reports the branch's merged pull request as #22 and `set_stage` is called with `stage: "done"` and a summary
- **THEN** in the first, the first `set_stage` call is refused by the merged gate, the stage stays monitor and the state still records the approval for #21 with archive; the second call moves the task to done with no `select` call during it, and the saved state has no recorded approval; and `pi-gui:archive-task` was emitted exactly once, after `agent_settled`
- **AND** in the second, `set_stage` called `select` once with a title whose first line is "PR #22 merged. Mark <task> done?" for the worktree's task name
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a merge choice on the merge card approves Done only for its pull request"`

#### Scenario: An epic workflow lead's automatic merge approves Done, and its other endings ask for Mark done

- **WHEN** a lead with the flag `pi-gui-workflow-lead` at stage monitor joins the merge queue automatically for a ready, green PR #21 with a closed review log, then the fake `gh` reports #21 as MERGED, `set_stage` is called with `stage: "done"` and a summary, and `agent_settled` is fired
- **AND** in a fresh worktree a lead with that flag at stage build whose fake `gh` reports no pull request calls `set_stage` with `stage: "done"`, `outcome: "completed"`, a reason and a summary, and the fake `select` answers "Mark done"
- **THEN** the first moves the task to done with no `select` call
- **AND** in the second, `select` was called once with the options exactly `["Mark done"]`, and the saved state has stage done and outcome completed
- **AND** in neither was `pi-gui:archive-task` emitted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a workflow lead's automatic merge approves Done and its other endings ask for Mark done"`

### Requirement: A ready pull request is offered for merging, with the archive choice

When a lead's turn settles in monitor with a UI and a ready pull request with no recorded approval, the plugin SHALL show, without waiting, the card "PR #<number> is ready. Merge it?" with "Merge and archive", "Merge, keep open" and "Not yet", taking a note. A Merge option SHALL record a merge approval with its archive choice, emit `pi-gui:merge-queue-join` and add a displayed `merge-queued` message, which starts a turn only with a note. "Not yet" SHALL remove the approval and pass on any note.

#### Scenario: A ready monitor lead is offered the merge card

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the monitor stage, the session holds the lead role, the context has a UI, a fake `gh` first on `PATH` prints a ready pull request numbered 21, and `agent_settled` is fired while the fake `select` never answers
- **THEN** the `agent_settled` handler returns, and `select` was called once with a title whose first line is "PR #21 is ready. Merge it?", the options "Merge and archive", "Merge, keep open" and "Not yet", and an `onNote` function
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a ready monitor lead is offered the merge card without waiting for the answer"`

#### Scenario: No merge card when it does not apply

- **WHEN** `agent_settled` is fired for a lead in the monitor stage whose fake `gh` prints a draft pull request, for a lead in the review stage with a ready pull request, for a session holding the implementer role in the monitor stage with a ready pull request, and for a lead in the monitor stage with a ready pull request but no UI
- **THEN** `select` is never called
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "no merge card when the pull request is not ready, outside monitor, for a worker, or without a UI"`

#### Scenario: The merge options record the approval, Not yet removes it, and a note reaches the lead

- **WHEN** the fake `gh` prints the ready PR #21 with `url` "https://github.com/acme/widgets/pull/21" and `baseRefName` "jk", the session id is "s", and in one worktree the merge card for PR #21 is answered with "Merge and archive"; in a second worktree it is answered with "Merge, keep open" and the note "bump the version"; in a third worktree whose task state records a merge approval for PR #20, it is answered with "Not yet", then offered again on the next `agent_settled` and answered with "Not yet" and the note "wait for QA", then offered again and closed without an answer
- **THEN** in the first, `pi-gui:merge-queue-join` was emitted exactly once with the data `{ sessionId: "s", pr: 21, url: "https://github.com/acme/widgets/pull/21", base: "jk" }`; exactly one message was sent, with custom type `merge-queued`, shown in the thread, content containing "PR #21" and "merge queue", and not set to start a turn; no `merge-approved` message was sent; and the task state records a merge approval for 21 with archive
- **AND** in the second, the join was emitted once with the same data, one `merge-queued` message was sent, set to start a turn, whose content ends with "The user added: bump the version", and the task state records a merge approval for 21 without archive
- **AND** in the third, the join was never emitted; the first "Not yet" sent nothing and left no recorded merge approval; the second "Not yet" sent one displayed message, set to start a turn, whose content contains "Not yet" and "wait for QA"; and closing sent nothing more
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "the merge options record the approval, not yet removes it, and a note reaches the lead"`

#### Scenario: The merge card in the app

- **WHEN** the desktop app opens a task worktree in the monitor stage with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` that prints a ready pull request numbered 21, and the user starts a lead thread
- **THEN** a card "PR #21 is ready. Merge it?" with the options "Merge and archive", "Merge, keep open" and "Not yet" is shown in the message box above its text field, the thread's row shows the waiting mark, and the send button reads "Send message"
- **AND** ticking "Merge, keep open", typing "bump the version" in the message box and clicking the send button shows one `merge-queued` message in the thread, and the model receives it as the next user message, ending with "The user added: bump the version"
- **AND** in a second run, typing "wait for QA" in the message box with no option ticked and clicking the send button closes the card, the model's next input is the user message "wait for QA", no `merge-queued` message is shown, and after that reply exactly one merge card is open
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts`

### Requirement: A task can end without merging, after the user approves

The lead SHALL be able to end a task from any stage without a merged pull request with `set_stage`, `stage: "done"`, `outcome: "completed"` or `"closed"`, and a reason. After the gates pass, the Done card asks the user, with the reason and the summary as its body. Once approved, the state records the outcome and the reason, the lead is named "[Done] <task>" or "[Closed] <task>", the reply contains the reason, and the task-done signal is sent once.

#### Scenario: Completing a task moves it to Done after the user approves

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the build stage with task name "look into it", the session holds the lead role, a fake `gh` first on `PATH` reports that the branch has no pull request, the fake UI records every `select` call and answers the Done card with "Done, keep open", and `set_stage` is called with `stage: "done"`, `outcome: "completed"`, `reason: "root cause found"` and `summary: "Found it."`
- **THEN** `select` was called once, with a title whose first line is "End look into it as completed?" and whose rest, trimmed, is exactly `root cause found`, a blank line and `Found it.`, and with the options "Done and archive" and "Done, keep open"
- **AND** the saved task state has stage done, outcome completed and reason "root cause found", the session name is "[Done] look into it", the reply contains "root cause found", and the task-done signal was emitted exactly once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "completing a task moves it to done after the user approves the card"`

#### Scenario: Closing a task moves it to Done after the user approves

- **WHEN** the same setup is used with task name "drop it" and `set_stage` is called with `stage: "done"`, `outcome: "closed"`, `reason: "fixed elsewhere"` and a summary
- **THEN** the Done card's title has the first line "Close drop it?" and its rest contains "fixed elsewhere"
- **AND** the saved outcome is closed and the session name is "[Closed] drop it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "closing a task moves it to done after the user approves the card"`

#### Scenario: A closed pull request may be left behind

- **WHEN** the same setup is used but the fake `gh` reports the branch's pull request in state CLOSED, once with `outcome: "completed"` and once, in a fresh worktree, with `outcome: "closed"`
- **THEN** the saved task state has stage done and outcome completed in the first, and stage done and outcome closed in the second
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a task whose pull request is closed can be completed or closed"`

### Requirement: An archive option announces the coming archive at once

The plugin SHALL emit `pi-gui:archive-task-pending` with the session id at once when "Done and archive" is applied in `set_stage`, and when Done applies from a "Merge and archive" approval. Picking "Merge and archive" on the merge card SHALL NOT emit it, because the task then waits in the merge queue. Other options SHALL NOT emit it. This is in addition to `pi-gui:archive-task`, which still comes when the run that applied Done settles unstopped.

#### Scenario: Archive options emit the pending event and keep-open options do not

- **WHEN** the lifecycle extension is loaded with a fake `pi` whose event bus delivers emitted events to listeners, in a temporary git task worktree at stage monitor, with the session id "s" holding the lead role:
  - (a) a fake `gh` reports pull request #21 as MERGED, `set_stage` is called with `stage: "done"` and a summary, and the fake `select` answers "Done and archive"
  - (b) the same in a fresh worktree with the answer "Done, keep open"
  - (c) in a fresh worktree the merge card for ready PR #21 is answered "Merge and archive"; then the fake `gh` reports #21 as MERGED and `set_stage` is called with `stage: "done"` and a summary
  - (d) the same as (c) in a fresh worktree with the answer "Merge, keep open", and the Done card that `set_stage` then shows answered "Done, keep open"
- **THEN** in (a), `pi-gui:archive-task-pending` was emitted exactly once, with the data `{ sessionId: "s" }`, during `set_stage`
- **AND** in (c), it was emitted exactly once, with that data, during `set_stage`, and not after the merge card answer
- **AND** in (b) and (d), it was never emitted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "archive options emit the pending event and keep-open options do not"`

### Requirement: A lead waiting on CI is named CI

While a task is in the monitor stage and its pull request is open with at least one required check pending and no required check failed, the system SHALL name the lead thread "[CI] <task>". A ready pull request SHALL keep the name "[Ready] <task>". Otherwise in monitor the name SHALL be "[Merge] <task>". Other stages SHALL ignore the CI state.

#### Scenario: The extension names a lead waiting on CI when its turn settles

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the monitor stage with task name "ship it", the session holds the lead role, and a fake `gh` script first on `PATH` prints an open, non-draft, mergeable pull request with one required check in progress and one failed optional check; then `session_start` and `agent_settled` are fired; then the fake `gh` prints the same pull request with that check failed and `agent_settled` is fired; then it prints it with that check successful and `agent_settled` is fired
- **THEN** after the first `agent_settled` the session name is "[CI] ship it" and the stored task state has `ciPending` true
- **AND** after the second the session name is "[Merge] ship it" and `ciPending` is false
- **AND** after the third the session name is "[Ready] ship it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-ready.test.ts "a lead turn settling in monitor names a lead waiting on CI"`

### Requirement: Checks-pending rule

A pull request SHALL count as waiting on CI when it is open, at least one required check is pending, and no required check failed. A pending check is a check run not COMPLETED, a commit status PENDING or EXPECTED, or a required check GitHub has not reported. Optional checks SHALL NOT matter. A failed check is a completed check run with a conclusion other than SUCCESS, NEUTRAL or SKIPPED, or a commit status FAILURE or ERROR. Draft and mergeable state SHALL NOT matter.

#### Scenario: What counts as waiting on CI

- **WHEN** the checks-pending rule is given the checks answer for a pull request, in which every check is required unless said otherwise
- **THEN** it is pending for each of: open with one check run in status IN_PROGRESS and an empty conclusion; open with one check run in status QUEUED; open with one successful check run and one in progress; open with one commit status in state PENDING; open with one commit status in state EXPECTED; an open draft with one check in progress; open with one required check not reported; open with one check in progress and one failed optional check
- **AND** it is not pending for each of: open with no checks and none required; open with only an optional check in progress; open with only successful checks; open with one failed check run and one in progress; open with one commit status in state ERROR and one check in progress; open with one commit status in state FAILURE and one check in progress; state CLOSED with one check in progress; state MERGED with one check in progress; JSON that does not parse
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "checks pending rule"`

### Requirement: A babysitter turn end refreshes the idle lead

When a PR Babysitter's turn settles in the monitor stage, the system SHALL run the lead's `/lifecycle-merge-check` command, with no model turn in the lead. The babysitter's plugin SHALL ask for it with the bus event `pi-gui:parent-command`. The app SHALL run the command in the thread's parent, and SHALL open that session first when it is not loaded.

#### Scenario: A babysitter wake-up makes the idle lead Ready and offers the merge card

- **WHEN** in the desktop app a lead in the monitor stage has settled with a fake `gh` that reports PR #21 open with a check in progress, so the lead is named "[CI] Ship it", the lead has started a PR Babysitter and is idle again, the fake `gh` is switched to report PR #21 open, not a draft, mergeable and with every check passed, and the babysitter's scheduled wake-up then fires and its run ends
- **THEN** the lead's title becomes "[Ready] Ship it" and the lead thread shows the card "PR #21 is ready. Merge it?"
- **AND** the model server received no request for the lead after the wake-up fired
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/babysitter-merge-refresh.spec.ts -g "a babysitter wake-up makes the idle lead Ready and offers the merge card" --repeat-each=3 --workers=3`

### Requirement: The lead's merge check command

The lifecycle plugin SHALL register the command `lifecycle-merge-check`. In an idle lead in the monitor stage, it SHALL do what the lead's monitor turn end does: re-check the pull request, store `ciPending` and `mergeReady`, rename the lead, and offer the merge card or join a workflow lead to the merge queue. A result whose task left monitor while `gh` ran SHALL change nothing. A busy lead SHALL ignore the command.

#### Scenario: The command names an idle lead by the pull request's checks

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the monitor stage with task name "ship it", the session holds the lead role, a fake `gh` first on `PATH` prints an open pull request with a check in progress, and the `lifecycle-merge-check` command handler is called with an idle context that has a UI; then the fake `gh` is switched to print the same pull request with that check failed and the handler is called again
- **THEN** after the first call the session name is "[CI] ship it", the stored task state has `ciPending` true and `mergeReady` false, and no card was offered
- **AND** after the second call the session name is "[Merge] ship it", the stored state has `ciPending` false and `mergeReady` false, and no card was offered
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "the merge check command names an idle lead by the pull request's checks"`

#### Scenario: The command merges a ready workflow lead's pull request with no card

- **WHEN** the same set-up runs with the `pi-gui-workflow-lead` flag set, a review log with no open blocking finding, and a fake `gh` that prints PR #21 open, not a draft, mergeable, with every check passed, `url` "https://github.com/acme/widgets/pull/21" and `baseRefName` "jk", and the command handler is called with an idle context that has a UI
- **THEN** the session name is "[Ready] ship it", the task state records a merge approval for 21 without archive, `pi-gui:merge-queue-join` was emitted once with `pr` 21, that url and base "jk", the plugin sent one displayed `merge-queued` message that names PR #21 and does not start a turn, and no card was offered
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "the merge check command merges a ready workflow lead's pull request with no card"`

#### Scenario: The command changes nothing when the task left monitor while gh ran

- **WHEN** the set-up of the first scenario uses a fake `gh` that writes the task state `{ "stage": "review", "taskName": "ship it" }` and then prints a ready pull request, and the command handler is called with an idle context that has a UI
- **THEN** the stored task state is exactly `{ "stage": "review", "taskName": "ship it" }`, the session name is "[Review] ship it", no card was offered and no message was sent
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "the merge check command changes nothing when the task left monitor while gh ran"`

#### Scenario: A busy lead ignores the command

- **WHEN** the set-up of the first scenario uses a fake `gh` that records each call in a file and prints a ready pull request, and the command handler is called with a context whose `isIdle()` returns false
- **THEN** the fake `gh` was never called, the stored task state is unchanged, the session name is unchanged, and no card was offered
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "a busy lead ignores the merge check command"`

### Requirement: A merge approval stands while the task is in the merge queue

When the task state records a merge approval for the ready pull request's number that the lead did not make, the plugin SHALL show no merge card, send no message and emit no join when a turn settles. A lead's approval follows the lead-decisions rules. A `set_stage` call that moves the task out of monitor to any stage other than done SHALL remove the approval, so the card is offered again when the task is back and ready.

#### Scenario: A queued approval shows nothing more, and leaving monitor clears it

- **WHEN** a lead in the monitor stage with task name "ship it", a UI and a fake `gh` that prints a ready PR #21 answers the merge card "Merge and archive"; then `agent_settled` is fired twice; then the session is reopened, `agent_start` is fired and `agent_settled` is fired; then `set_stage` is called with `stage: "review"`
- **THEN** `select` was called exactly once before the `set_stage` call
- **AND** in all, exactly one `merge-queued` message was sent and `pi-gui:merge-queue-join` was emitted exactly once
- **AND** after the `set_stage` call the stage is review and the task state has no merge approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a queued approval shows nothing more, and leaving monitor clears it"`

### Requirement: The lead joins the merge queue when the user types merge

The lifecycle plugin SHALL offer the lead the tool `join_merge_queue` with an optional `archive` flag. In monitor, with an open pull request, it SHALL record a merge approval with that archive choice, emit `pi-gui:merge-queue-join` and reply that the task waits in the merge queue. It SHALL refuse, changing nothing, outside monitor, for a worker, and without an open pull request.

#### Scenario: The tool joins only a lead at monitor with an open pull request

- **WHEN** the session id is "s", a lead at stage monitor whose fake `gh` prints open PR #21 with one check in progress, `url` "https://github.com/acme/widgets/pull/21" and `baseRefName` "jk" calls `join_merge_queue` with `archive: true`; in fresh worktrees a lead at stage review calls it, an implementer at stage monitor calls it, and a lead at stage monitor whose fake `gh` reports no pull request calls it
- **THEN** the first reply contains "PR #21" and "merge queue", the task state records a merge approval for 21 with archive, and `pi-gui:merge-queue-join` was emitted once with `{ sessionId: "s", pr: 21, url: "https://github.com/acme/widgets/pull/21", base: "jk" }`
- **AND** the other three replies say why nothing was done, and in each of those worktrees the task state is unchanged and no join was emitted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-queue.test.ts "the tool joins only a lead at monitor with an open pull request"`

### Requirement: The queue's leave command clears the approval and tells the lead

The lifecycle plugin SHALL register the command `lifecycle-merge-queue-left`, with `removed` or `off <reason>` as its arguments. It SHALL remove the merge approval and send a displayed `merge-queue-left` message that starts a turn, as a steer while the lead runs, names the pull request and says not to merge. After `removed` or `off`, neither the epic workflow nor Lead decides SHALL approve that pull request again; the merge card or `join_merge_queue` can. An eject SHALL NOT use this command.

#### Scenario: Leaving the queue clears the approval, tells the lead, and the card comes back

- **WHEN** a lead at stage monitor whose fake `gh` prints a ready PR #21 answers the merge card "Merge, keep open"; then the `lifecycle-merge-queue-left` handler is called with the argument "removed" and a context whose `isIdle()` returns false; then `agent_settled` is fired
- **AND** in a fresh worktree the same approval is made and the handler is called with the arguments "off The merge queue is off: merge-queue.json is invalid." and an idle context
- **THEN** in the first, the task state has no merge approval; one displayed `merge-queue-left` message was sent with `deliverAs` "steer", set to start a turn, whose content contains "The user removed PR #21 from the merge queue" and "Do not merge"; and after `agent_settled` `select` was called a second time with the title "PR #21 is ready. Merge it?"
- **AND** in the second, the task state has no merge approval and one displayed `merge-queue-left` message was sent, set to start a turn, whose content contains "PR #21", "Do not merge" and "merge-queue.json is invalid"
- **AND** in a third worktree a workflow lead (flag `pi-gui-workflow-lead`) whose ready, green PR #21 joined the queue on its own gets the handler with "removed" and then settles twice while PR #21 is ready: after that the task state has no merge approval, and no `merge-queued` message and no `pi-gui:merge-queue-join` came after the handler call
- **AND** in a fifth worktree a workflow lead whose ready, green PR #21 joined the queue on its own gets the handler with "off The merge queue is off: merge-queue.json is invalid." and then settles twice while PR #21 is ready: the task state has no merge approval, exactly one `merge-queue-left` message was sent, and no `merge-queued` message and no `pi-gui:merge-queue-join` came after the handler call
- **AND** in a fourth worktree a lead with `merge` on "lead" whose lead approval for PR #21 gets the handler with "removed" and then settles while PR #21 is ready: the merge card "PR #21 is ready. Merge it?" is shown, and no `pi-gui.decision` entry, `merge-queued` message or join came after the handler call until the card is answered "Merge, keep open", after which one join was emitted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-queue.test.ts "leaving the queue clears the approval, tells the lead, and the card comes back"`

### Requirement: A discuss lead without a task name is tagged Discuss

When a lead thread's task is in discuss and has no task name, the system SHALL put "[Discuss] " in front of the thread's current name at each run, once, and SHALL leave a thread with no name unchanged. Once the task has a name, the lead SHALL be named by stage and task as before.

#### Scenario: The tag goes in front of the current name

- **WHEN** a lead thread in a task worktree whose task state is stage discuss with no task name, and whose session name is "New thread", starts a run, then starts a second run
- **THEN** after the first run its session name is "[Discuss] New thread", and after the second run it is still "[Discuss] New thread" and the name was set only once
- **AND** when its session name is then set to "Shape the intake" and it starts a run, the name becomes "[Discuss] Shape the intake"
- **AND** when the lead then calls `set_stage` with `stage: "discuss"` and `task_name: "Fix x"`, the name becomes "[Discuss] Fix x"
- **AND** a second lead in the same kind of task whose session has no name starts a run, and its session name is never set
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/discuss-title.test.ts "a discuss lead without a task name is tagged Discuss in front of its title"`

### Requirement: The understanding can be confirmed without leaving discuss

When the lead calls `set_stage` with `stage: "discuss"` while the task is in discuss and passes an `understanding`, `set_stage` SHALL show the same "Does this capture what you want?" card as a move to design, with the same options and the same decision rules. Only a yes SHALL store the text as `understanding`, together with the `task_name` and `backlog_task` of the call. The stage SHALL stay discuss after any answer. Anything but a yes SHALL leave the task state file unchanged.

#### Scenario: A yes in discuss stores the summary and keeps discuss

- **WHEN** the lead of a task in discuss with no task name calls `set_stage` with `stage: "discuss"`, `task_name: "Epic X"`, `backlog_task: "TASK-470"` and an `understanding`, once with the user picking "Yes, that's right" and once in a second task with the user picking "No, needs changes"
- **THEN** each call shows one card whose title's first line is "Does this capture what you want?", whose title after that line is exactly the `understanding` text, and whose options are exactly "Yes, that's right" and "No, needs changes"
- **AND** after the yes, the reply says "Stage is now discuss" and the task state holds stage discuss, task name "Epic X", backlog task "TASK-470" and the `understanding` text
- **AND** after the no, the reply says the stage stays discuss and the task state file is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/epic-confirmation.test.ts "a confirmed understanding in discuss is stored and the stage stays discuss"`

### Requirement: A workflow thread is named by its task without a stage tag

When pi-gui says a lead thread runs an epic workflow and its task has a name, the system SHALL name the thread as a lead is named, without the stage tag: "<backlog task>: <task name>" when a backlog task is linked, else the task name. This SHALL hold in every stage except done, which keeps its ending tag. A lead that runs no workflow SHALL keep its stage tag. The name SHALL be set at each run, after each `set_stage` call, and after each `propose_epic_plan` result.

#### Scenario: A running workflow thread confirms and loses the Discuss tag

- **WHEN** a lead thread whose task state is stage discuss with no task name, whose session name is "Session Boundary Error Resume", and for which the host says it runs a workflow, starts a run, then calls `set_stage` with `stage: "discuss"`, `task_name: "Epic X"`, `backlog_task: "TASK-470"` and an `understanding`, and the user picks "Yes, that's right"
- **THEN** after the run starts its name is "[Discuss] Session Boundary Error Resume", and after the call its name is "TASK-470: Epic X" and the task state holds the `understanding`
- **AND** a second lead with the same task state and the same call, for which the host says it runs no workflow, is named "[Discuss] TASK-470: Epic X"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/epic-confirmation.test.ts "a running workflow thread that confirms is named by its task without a stage tag"`

#### Scenario: An approved plan card drops the Discuss tag

- **WHEN** a lead thread whose task state is stage discuss with task name "Epic X", backlog task "TASK-470" and an `understanding` is named "[Discuss] TASK-470: Epic X", the host starts saying the thread runs a workflow, and the lifecycle plugin's `tool_result` handlers get a `propose_epic_plan` result
- **THEN** the thread's name is "TASK-470: Epic X" without a new run
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/epic-confirmation.test.ts "an approved plan card names the thread by its task without a stage tag"`

### Requirement: Which checks are required

The required checks SHALL be the ones GitHub requires for the pull request's base branch, from classic branch protection and from rulesets. A reported check SHALL count as required when GitHub marks it `isRequired` for the pull request. A required name with no such check SHALL count as a pending required check, also when another app reported a check of that name.

#### Scenario: Required checks come from every source, and a missing one is pending

- **WHEN** the rule is given answers whose base branch requires "build" only through rulesets, only through `branchProtectionRule`, only through `refUpdateRule`, and through all three; each once with "build" passed and required, once with no check reported, and once with a passed "build" whose `isRequired` is false; and an answer of two pages whose second page holds a failed required check
- **THEN** in each of the four sources the first is ready with one check in all, and the second and third are not ready, pending, with "build" named as missing
- **AND** the two-page answer is not ready and names the check of the second page as failed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "required checks come from every source, and a missing one is pending"`

### Requirement: The Done card waits for queued messages

`set_stage` with `stage: "done"` SHALL NOT show the Done card, or apply the lead's own Done decision, while the app's queue of the thread holds a message. All queued messages count: the user's messages, messages from other threads and shell commands. The stage SHALL stay as it is, and the plugin SHALL tell the agent to end its turn, handle the queued message and call `set_stage` again.

#### Scenario: A message queued before Done is handled first

- **WHEN** in the real app a lead's task is in monitor and its pull request is merged, the lead's reply is held, the user queues the shell command "!echo waited" and then "one more thing", and the released reply calls `set_stage` with `stage: "done"` and a summary
- **THEN** no Done card shows, the tool result says that a queued message waits and that the stage stays monitor
- **WHEN** the agent ends its turn, the shell command runs, and the agent gets "one more thing" and calls `set_stage` the same way in that turn
- **THEN** the Done card shows
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "a message queued before done is handled first"`

#### Scenario: A queued message holds back the lead's own Done decision

- **GIVEN** a lead in monitor with a merged pull request, whose Done decision is on "Lead decides", and a host that says whether a message is queued
- **WHEN** a message is queued and the lead calls `set_stage` with `stage: "done"`, a summary and its Done decision
- **THEN** the reply says that a queued message waits, no gate ran, no decision was posted, and the task state is unchanged
- **WHEN** in a second task the message is queued while the merged gate runs
- **THEN** the reply says that a queued message waits, the stage stays monitor and no decision was posted
- **WHEN** the queue is empty and the lead calls it again
- **THEN** the task is at done
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "a queued message holds back the lead's own Done decision"`

### Requirement: An answer on a merge card shown again acts like one on the live card

When a lead at stage monitor receives pi-gui's message with the answer to a merge card "PR #N is ready. Merge it?" shown again after a launch, the plugin SHALL act as for the live card, with no note: "Merge and archive" and "Merge, keep open" put the open pull request N in the merge queue with archive true and false; "Not yet" removes a recorded merge approval. Nothing else SHALL change the approval.

#### Scenario: A merge answer on a merge card shown again joins the merge queue

- **WHEN** a lead at stage monitor whose fake `gh` reports PR #21 as OPEN receives, as a finished message, pi-gui's message with the answer "Merge and archive" to the card "PR #21 is ready. Merge it?" shown again
- **THEN** the task state records the merge approval for PR #21 with archive true, and the plugin emitted one merge queue join event for PR #21
- **AND** after a second such message with the answer "Not yet", the task state records no merge approval
- **AND** after such messages with the answer "Merge, keep open" to the card "Which database?", with no answer, and with the answer "Merge, keep open" to "PR #21 is ready. Merge it?" received by a worker thread in the same task, the task state records no merge approval and no further join event was emitted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a merge answer on a merge card shown again joins the merge queue"`
