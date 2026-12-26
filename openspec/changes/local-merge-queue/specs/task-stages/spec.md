## MODIFIED Requirements

### Requirement: Merge readiness rule

A pull request SHALL count as ready to merge when it is open, not a draft, its `mergeable` is `MERGEABLE`, and every reported check has finished as success, neutral or skipped. No reported checks counts as passed. `mergeStateStatus` SHALL NOT change the result: the merge queue brings a branch that is behind its base up to date when the task is at the head.

#### Scenario: What counts as ready to merge

- **WHEN** the readiness rule is given pull request JSON from `gh pr view --json state,isDraft,mergeable,mergeStateStatus,statusCheckRollup`
- **THEN** it is ready for: open, not draft, mergeable, no checks; open, not draft, mergeable, with one successful, one neutral and one skipped check; open, not draft, mergeable, `mergeStateStatus` CLEAN, no checks; and open, not draft, mergeable, `mergeStateStatus` BEHIND, no checks
- **AND** it is not ready for each of: a draft; state CLOSED; state MERGED; mergeable CONFLICTING; mergeable UNKNOWN; one failing check; one check still in progress; one commit status in state PENDING; JSON that does not parse
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "pull request readiness"`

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

## ADDED Requirements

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

## REMOVED Requirements

### Requirement: A merge approval stands until the pull request is merged

**Reason**: A merge approval no longer starts a merge. It puts the task in the merge queue, and the queue tells the lead when to merge. The plugin no longer sends `merge-approved` messages.

**Migration**: See "A merge approval stands while the task is in the merge queue" and the `merge-queue` capability.
