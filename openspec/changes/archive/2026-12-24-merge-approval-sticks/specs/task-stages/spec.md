## MODIFIED Requirements

### Requirement: Merge readiness rule

A pull request SHALL count as ready to merge when it is open, not a draft, its `mergeable` is `MERGEABLE`, its `mergeStateStatus` is not `BEHIND`, and every reported check has finished as success, neutral or skipped. No reported checks counts as passed. A missing `mergeStateStatus` SHALL NOT change the result.

#### Scenario: What counts as ready to merge

- **WHEN** the readiness rule is given pull request JSON from `gh pr view --json state,isDraft,mergeable,mergeStateStatus,statusCheckRollup`
- **THEN** it is ready for: open, not draft, mergeable, no checks; open, not draft, mergeable, with one successful, one neutral and one skipped check; and open, not draft, mergeable, `mergeStateStatus` CLEAN, no checks
- **AND** it is not ready for each of: a draft; state CLOSED; state MERGED; mergeable CONFLICTING; mergeable UNKNOWN; open, not draft, mergeable, `mergeStateStatus` BEHIND, no checks; one failing check; one check still in progress; one commit status in state PENDING; JSON that does not parse
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "pull request readiness"`

### Requirement: Merge readiness is re-checked in monitor

The system SHALL re-check readiness with `gh pr view`, asking for `mergeStateStatus` among the fields, each time a lead turn settles in the monitor stage. It SHALL treat a failed command as not ready, and SHALL NOT run the check in any other stage.

#### Scenario: Readiness is refreshed only in monitor

- **WHEN** the refresh is run with a fake command runner, once in the monitor stage with a ready pull request, once in the monitor stage with `gh` exiting non-zero, and once in the review stage
- **THEN** the first stores ready in the task state, returns the name "[Ready] <task>", and called `gh pr view` with a `--json` field list that contains `mergeStateStatus`; the second stores not ready and returns "[Merge] <task>"; the third never calls `gh` and returns "[Review] <task>"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "merge readiness is refreshed only in monitor"`

#### Scenario: The extension renames the lead when its turn settles

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the monitor stage with task name "ship it", the session holds the lead role, and a fake `gh` script placed first on `PATH` prints a ready pull request; then `session_start` and `agent_settled` are fired; then the fake `gh` is switched to print a draft pull request and `agent_settled` is fired again
- **THEN** after the first `agent_settled` the session name is "[Ready] ship it"
- **AND** after the second it is "[Merge] ship it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-ready.test.ts "a lead turn settling in monitor renames the lead by readiness"`

### Requirement: At most one merge card, closed by a new run

The system SHALL keep at most one merge card open per thread, SHALL close it unanswered when a run starts in that thread, and SHALL offer it again the next time a lead turn settles while the pull request is ready and the task state records no merge approval for its number.

#### Scenario: One card at a time, and a new run closes it

- **WHEN** the merge card is open and `agent_settled` is fired again, then `agent_start` is fired, then `agent_settled` is fired again
- **THEN** the second `agent_settled` opens no second card, `agent_start` aborts the open card's signal, and the third `agent_settled` opens a new card
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "one merge card at a time, and a new run closes it"`

### Requirement: A ready pull request is offered for merging, with the archive choice

When a lead's turn settles in monitor with a UI and a ready pull request with no recorded approval, the plugin SHALL show, without waiting, the card "PR #<number> is ready. Merge it?" with "Merge and archive", "Merge, keep open" and "Not yet", taking a note. A Merge option SHALL record a merge approval for that number with its archive choice, and add a displayed `merge-approved` message that starts a turn and ends with any note. "Not yet" SHALL remove the approval and pass on any note.

#### Scenario: A ready monitor lead is offered the merge card

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the monitor stage, the session holds the lead role, the context has a UI, a fake `gh` first on `PATH` prints a ready pull request numbered 21, and `agent_settled` is fired while the fake `select` never answers
- **THEN** the `agent_settled` handler returns, and `select` was called once with a title whose first line is "PR #21 is ready. Merge it?", the options "Merge and archive", "Merge, keep open" and "Not yet", and an `onNote` function
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a ready monitor lead is offered the merge card without waiting for the answer"`

#### Scenario: No merge card when it does not apply

- **WHEN** `agent_settled` is fired for a lead in the monitor stage whose fake `gh` prints a draft pull request, for a lead in the review stage with a ready pull request, for a session holding the implementer role in the monitor stage with a ready pull request, and for a lead in the monitor stage with a ready pull request but no UI
- **THEN** `select` is never called
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "no merge card when the pull request is not ready, outside monitor, for a worker, or without a UI"`

#### Scenario: The merge options record the approval, Not yet removes it, and a note reaches the lead

- **WHEN** in one worktree the merge card for PR #21 is answered with "Merge and archive"; in a second worktree it is answered with "Merge, keep open" and the note "bump the version"; in a third worktree whose task state records a merge approval for PR #20, it is answered with "Not yet", then offered again on the next `agent_settled` and answered with "Not yet" and the note "wait for QA", then offered again and closed without an answer
- **THEN** in the first, exactly one message was sent, with custom type `merge-approved`, shown in the thread, content naming "PR #21", and set to start a turn, and the task state records a merge approval for 21 with archive
- **AND** in the second, one `merge-approved` message was sent whose content ends with "The user added: bump the version", and the task state records a merge approval for 21 without archive
- **AND** in the third, the first "Not yet" sent nothing and left no recorded merge approval; the second "Not yet" sent one displayed message, set to start a turn, whose content contains "Not yet" and "wait for QA"; and closing sent nothing more
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "the merge options record the approval, not yet removes it, and a note reaches the lead"`

#### Scenario: The merge card in the app

- **WHEN** the desktop app opens a task worktree in the monitor stage with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` that prints a ready pull request numbered 21, and the user starts a lead thread
- **THEN** a card "PR #21 is ready. Merge it?" with the options "Merge and archive", "Merge, keep open" and "Not yet" is shown in the message box above its text field, the thread's row shows the waiting mark, and the send button reads "Send message"
- **AND** ticking "Merge, keep open", typing "bump the version" in the message box and clicking the send button shows one `merge-approved` message in the thread, and the model receives it as the next user message, ending with "The user added: bump the version"
- **AND** in a second run, typing "wait for QA" in the message box with no option ticked and clicking the send button closes the card, the model's next input is the user message "wait for QA", no second `merge-approved` message is shown, and after that reply exactly one merge card is open
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts`

## ADDED Requirements

### Requirement: A merge approval stands until the pull request is merged

When the task state records a merge approval for the ready pull request's number, the plugin SHALL NOT show the merge card. It SHALL send one displayed `merge-approved` message that starts a turn and names the pull request, and keep the archive choice. It SHALL send at most one per ready episode, counting the card's own message, also after the session is reopened. A settle that finds the pull request not ready ends the episode.

#### Scenario: An approval stands until the pull request is merged

- **WHEN** a lead in the monitor stage with task name "ship it", a UI and a fake `gh` that prints a ready PR #21 answers the merge card "Merge and archive"; then `agent_settled` is fired again; then the fake `gh` is switched to print PR #21 open, not a draft, mergeable, with `mergeStateStatus` BEHIND, and `agent_settled` is fired; then the fake `gh` is switched back to the ready pull request and `agent_settled` is fired twice; then the session is reopened, `agent_start` is fired and `agent_settled` is fired
- **THEN** `select` was called exactly once in the whole run
- **AND** after the second `agent_settled` only the card's one `merge-approved` message was sent
- **AND** while the branch is behind nothing more was sent and the session name is "[Merge] ship it"
- **AND** after the pull request is ready again exactly one more message was sent, with custom type `merge-approved`, shown in the thread, set to start a turn, and content naming "PR #21"
- **AND** the task state still records a merge approval for 21 with archive
- **AND** after the session is reopened no further message was sent
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a merge approval stands: no second card, and one automatic merge message each time the pull request is ready again"`
