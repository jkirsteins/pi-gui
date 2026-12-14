## ADDED Requirements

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

A merged ending SHALL apply with no card when the task state records a merge approval for the number of the branch's merged pull request. The merge card's Merge options record one, and the epic workflow's automatic `merge-approved` message records one without archive. Another number SHALL NOT count. Applying Done SHALL clear it, and one that chose to archive archives like "Done and archive". A lead with the flag `pi-gui-workflow-lead` SHALL get only "Mark done" on a Done card.

#### Scenario: A Merge choice on the merge card approves Done for that pull request

- **WHEN** a lead at stage monitor is offered the merge card for ready PR #21 and it is answered "Merge and archive"; then the fake `gh` reports #21 as OPEN and `set_stage` is called with `stage: "done"` and a summary; then the fake `gh` reports #21 as MERGED and `set_stage` is called the same way; then `agent_settled` is fired
- **AND** in a fresh worktree the merge card for #21 is answered "Merge, keep open", and then the fake `gh` reports the branch's merged pull request as #22 and `set_stage` is called with `stage: "done"` and a summary
- **THEN** in the first, the first `set_stage` call is refused by the merged gate, the stage stays monitor and the state still records the approval for #21 with archive; the second call moves the task to done with no `select` call during it, and the saved state has no recorded approval; and `pi-gui:archive-task` was emitted exactly once, after `agent_settled`
- **AND** in the second, `set_stage` called `select` once with a title whose first line is "PR #22 merged. Mark <task> done?" for the worktree's task name
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a merge choice on the merge card approves Done only for its pull request"`

#### Scenario: An epic workflow lead's automatic merge approves Done, and its other endings ask for Mark done

- **WHEN** a lead with the flag `pi-gui-workflow-lead` at stage monitor gets the automatic `merge-approved` message for a ready, green PR #21 with a closed review log, then the fake `gh` reports #21 as MERGED, `set_stage` is called with `stage: "done"` and a summary, and `agent_settled` is fired
- **AND** in a fresh worktree a lead with that flag at stage build whose fake `gh` reports no pull request calls `set_stage` with `stage: "done"`, `outcome: "completed"`, a reason and a summary, and the fake `select` answers "Mark done"
- **THEN** the first moves the task to done with no `select` call
- **AND** in the second, `select` was called once with the options exactly `["Mark done"]`, and the saved state has stage done and outcome completed
- **AND** in neither was `pi-gui:archive-task` emitted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a workflow lead's automatic merge approves Done and its other endings ask for Mark done"`

### Requirement: A ready pull request is offered for merging, with the archive choice

When a lead's turn settles in monitor with a UI and a ready pull request, the plugin SHALL show, without waiting, the card "PR #<number> is ready. Merge it?" with the options "Merge and archive", "Merge, keep open" and "Not yet", taking a note. A Merge option SHALL record a merge approval for that number with its archive choice, and add a displayed `merge-approved` message that starts a turn and ends with any note. "Not yet" SHALL remove the approval and pass on any note.

#### Scenario: A ready monitor lead is offered the merge card

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the monitor stage, the session holds the lead role, the context has a UI, a fake `gh` first on `PATH` prints a ready pull request numbered 21, and `agent_settled` is fired while the fake `select` never answers
- **THEN** the `agent_settled` handler returns, and `select` was called once with a title whose first line is "PR #21 is ready. Merge it?", the options "Merge and archive", "Merge, keep open" and "Not yet", and an `onNote` function
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a ready monitor lead is offered the merge card without waiting for the answer"`

#### Scenario: No merge card when it does not apply

- **WHEN** `agent_settled` is fired for a lead in the monitor stage whose fake `gh` prints a draft pull request, for a lead in the review stage with a ready pull request, for a session holding the implementer role in the monitor stage with a ready pull request, and for a lead in the monitor stage with a ready pull request but no UI
- **THEN** `select` is never called
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "no merge card when the pull request is not ready, outside monitor, for a worker, or without a UI"`

#### Scenario: The merge options record the approval, Not yet removes it, and a note reaches the lead

- **WHEN** the merge card for PR #21 is answered with "Merge and archive"; then offered again and answered with "Merge, keep open" and the note "bump the version"; then offered again and answered with "Not yet"; then answered with "Not yet" and the note "wait for QA"; then closed without an answer
- **THEN** after "Merge and archive" exactly one message was sent, with custom type `merge-approved`, shown in the thread, content naming "PR #21", and set to start a turn, and the task state records a merge approval for 21 with archive
- **AND** after "Merge, keep open" a second `merge-approved` message was sent whose content ends with "The user added: bump the version", and the task state records a merge approval for 21 without archive
- **AND** the first "Not yet" sent nothing and left no recorded merge approval; the second "Not yet" sent one displayed message, set to start a turn, whose content contains "Not yet" and "wait for QA"; and closing sent nothing more
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "the merge options record the approval, not yet removes it, and a note reaches the lead"`

#### Scenario: The merge card in the app

- **WHEN** the desktop app opens a task worktree in the monitor stage with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` that prints a ready pull request numbered 21, and the user starts a lead thread
- **THEN** a card "PR #21 is ready. Merge it?" with the options "Merge and archive", "Merge, keep open" and "Not yet" is shown above the message box, the thread's row shows the waiting mark, and the send button reads "Send message"
- **AND** ticking "Merge, keep open", typing "bump the version" in the card and clicking the card's Send shows one `merge-approved` message in the thread, and the model receives it as the next user message, ending with "The user added: bump the version"
- **AND** in a second run, typing "wait for QA" in the card with no option ticked and clicking Send closes the card, the model's next input is the user message "wait for QA", no second `merge-approved` message is shown, and after that reply exactly one merge card is open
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
- **THEN** `select` was called once, with a title whose first line is "Close drop it?" and whose rest contains "fixed elsewhere"
- **AND** the saved task state has stage done, outcome closed and reason "fixed elsewhere", the session name is "[Closed] drop it", the reply contains "fixed elsewhere", and the task-done signal was emitted exactly once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "closing a task moves it to done after the user approves the card"`

#### Scenario: A closed pull request may be left behind

- **WHEN** the same setup is used but the fake `gh` reports the branch's pull request in state CLOSED, once with `outcome: "completed"` and once, in a fresh worktree, with `outcome: "closed"`
- **THEN** the saved task state has stage done and outcome completed in the first, and stage done and outcome closed in the second
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a task whose pull request is closed can be completed or closed"`

## MODIFIED Requirements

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

## REMOVED Requirements

### Requirement: A ready pull request is offered for merging

**Reason**: The merge card gets the options "Merge and archive", "Merge, keep open" and "Not yet", records the user's approval of Done, and carries the user's note. The rule moves to "A ready pull request is offered for merging, with the archive choice".

**Migration**: The test "merge sends a displayed merge-approved message that starts a turn, not yet and closing send nothing" is replaced by "the merge options record the approval, not yet removes it, and a note reaches the lead". The other merge card tests keep their names.

### Requirement: A task can end without merging, as completed or closed

**Reason**: Ending without merging now waits for the user's approval on the Done card. The rule moves to "A task can end without merging, after the user approves".

**Migration**: The tests "completing a task without merging moves it to done without a card" and "closing a task without merging moves it to done without a card" are renamed "completing a task moves it to done after the user approves the card" and "closing a task moves it to done after the user approves the card".
