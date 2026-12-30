## ADDED Requirements

### Requirement: A user's Merge choice approves Done for its pull request

A merged ending SHALL apply with no card when the task state records the user's merge approval for the number of the branch's merged pull request. An approval by the lead or another agent, or for another number, SHALL NOT approve Done: the Done card follows. Applying Done SHALL clear the approval, and one that chose to archive archives like "Done and archive". A lead with the flag `pi-gui-workflow-lead` SHALL get only "Mark done" on a Done card, and SHALL NOT archive itself.

#### Scenario: A Merge choice on the merge card approves Done for that pull request

- **WHEN** a lead at stage monitor is offered the merge card for ready PR #21 and it is answered "Merge and archive"; then the fake `gh` reports #21 as OPEN and `set_stage` is called with `stage: "done"` and a summary; then the fake `gh` reports #21 as MERGED and `set_stage` is called the same way; then `agent_settled` is fired
- **AND** in a fresh worktree the merge card for #21 is answered "Merge, keep open", and then the fake `gh` reports the branch's merged pull request as #22 and `set_stage` is called with `stage: "done"` and a summary
- **THEN** in the first, the first `set_stage` call is refused by the merged gate, the stage stays monitor and the state still records the approval for #21 with archive; the second call moves the task to done with no `select` call during it, and the saved state has no recorded approval; and `pi-gui:archive-task` was emitted exactly once, after `agent_settled`
- **AND** in the second, `set_stage` called `select` once with a title whose first line is "PR #22 merged. Mark <task> done?" for the worktree's task name

#### Scenario: A subtask lead's Done follows from the user's Merge choice, not from the workflow lead's

- **WHEN** a lead with the flag `pi-gui-workflow-lead` at stage monitor gets the merge card for a ready PR #21, the user's answer is "Merge and archive", then the fake `gh` reports #21 as MERGED, `set_stage` is called with `stage: "done"` and a summary, and `agent_settled` is fired
- **AND** in a fresh worktree the same happens with the answer given by an agent, and the Done card is answered "Mark done"
- **AND** in a fresh worktree a lead with that flag at stage build whose fake `gh` reports no pull request calls `set_stage` with `stage: "done"`, `outcome: "completed"`, a reason and a summary, and the fake `select` answers "Mark done"
- **THEN** the first moves the task to done with no `select` call after the merge card
- **AND** in the second and third, `set_stage` called `select` once with the options exactly `["Mark done"]`, and the saved stage is done
- **AND** in none was `pi-gui:archive-task` emitted

### Requirement: The merge check command does what the lead's monitor turn end does

The lifecycle plugin SHALL register the command `lifecycle-merge-check`. In an idle lead in the monitor stage, it SHALL do what the lead's monitor turn end does: re-check the pull request, store `ciPending` and `mergeReady`, rename the lead, and offer the merge card. A result whose task left monitor while `gh` ran SHALL change nothing. A busy lead SHALL ignore the command.

#### Scenario: The command names an idle lead by the pull request's checks

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the monitor stage with task name "ship it", the session holds the lead role, a fake `gh` first on `PATH` prints an open pull request with a check in progress, and the `lifecycle-merge-check` command handler is called with an idle context that has a UI; then the fake `gh` is switched to print the same pull request with that check failed and the handler is called again
- **THEN** after the first call the session name is "[CI] ship it", the stored task state has `ciPending` true and `mergeReady` false, and no card was offered
- **AND** after the second call the session name is "[Merge] ship it", the stored state has `ciPending` false and `mergeReady` false, and no card was offered

#### Scenario: The command changes nothing when the task left monitor while gh ran

- **WHEN** the set-up of the first scenario uses a fake `gh` that writes the task state `{ "stage": "review", "taskName": "ship it" }` and then prints a ready pull request, and the command handler is called with an idle context that has a UI
- **THEN** the stored task state is exactly `{ "stage": "review", "taskName": "ship it" }`, the session name is "[Review] ship it", no card was offered and no message was sent

#### Scenario: A busy lead ignores the command

- **WHEN** the set-up of the first scenario uses a fake `gh` that records each call in a file and prints a ready pull request, and the command handler is called with a context whose `isIdle()` returns false
- **THEN** the fake `gh` was never called, the stored task state is unchanged, the session name is unchanged, and no card was offered

## MODIFIED Requirements

### Requirement: The queue's leave command clears the approval and tells the lead

The command `lifecycle-merge-queue-left`, with the arguments `removed` or `off <reason>`, SHALL remove the merge approval and send a displayed `merge-queue-left` message. It starts a turn, steers a running lead, names the pull request and says not to merge. After it, the task lead SHALL NOT approve that pull request on its own; the merge card or `join_merge_queue` can. Every lead's card SHALL then say that the pull request left the queue, and when. An eject SHALL NOT use this command.

#### Scenario: Leaving the queue clears the approval, tells the lead, and the card comes back

- **WHEN** a lead at stage monitor whose fake `gh` prints a ready PR #21 answers the merge card "Merge, keep open"; then the `lifecycle-merge-queue-left` handler is called with the argument "removed" and a context whose `isIdle()` returns false; then `agent_settled` is fired
- **AND** in a fresh worktree the same approval is made and the handler is called with the arguments "off The merge queue is off: merge-queue.json is invalid." and an idle context
- **THEN** in the first, the task state has no merge approval; one displayed `merge-queue-left` message was sent with `deliverAs` "steer", set to start a turn, whose content contains "The user removed PR #21 from the merge queue" and "Do not merge"; and after `agent_settled` `select` was called a second time with a title whose first line is "PR #21 is ready. Merge it?" and which contains "This pull request left the merge queue before it merged: it was removed, or the queue was off. A Merge option puts it in the queue again.", a text the first card did not contain
- **AND** in the second, the task state has no merge approval and one displayed `merge-queue-left` message was sent, set to start a turn, whose content contains "PR #21", "Do not merge" and "merge-queue.json is invalid"
- **AND** in a third worktree a lead with `merge` on "lead" whose lead approval for PR #21 gets the handler with "removed" and then settles while PR #21 is ready: the merge card "PR #21 is ready. Merge it?" is shown, it contains the same sentence as in the first, and no `pi-gui.decision` entry, `merge-queued` message or join came after the handler call until the card is answered "Merge, keep open", after which one join was emitted
- **AND** in a fourth worktree a lead with the flag `pi-gui-workflow-lead` whose merge card for PR #21 was answered "Merge, keep open" gets the handler with "removed" and then settles while PR #21 is ready: the task state has no merge approval, `select` was called a second time with a title whose first line is "PR #21 is ready. Merge it?" and which contains the same sentence as in the first, and no join came after the handler call until that card is answered "Merge, keep open", after which one join was emitted; and after the handler is called with "removed" again 60 seconds later and the lead settles, `select` was called a third time, the second and the third card each contain "It left the queue at " with the UTC date and time of their own handler call, and no join came after the second handler call

## REMOVED Requirements

### Requirement: A Merge choice or the workflow's merge approves Done for its pull request

**Reason**: Replaced by "A user's Merge choice approves Done for its pull request". The workflow no longer approves a merge by itself.
**Migration**: None.

### Requirement: The lead's merge check command

**Reason**: Replaced by "The merge check command does what the lead's monitor turn end does". A subtask lead gets the merge card like any other lead.
**Migration**: None.
