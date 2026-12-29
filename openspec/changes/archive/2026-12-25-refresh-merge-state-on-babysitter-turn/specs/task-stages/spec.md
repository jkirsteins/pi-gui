## ADDED Requirements

### Requirement: A babysitter turn end refreshes the idle lead

When a PR Babysitter's turn settles in the monitor stage, the system SHALL run the lead's `/lifecycle-merge-check` command, with no model turn in the lead. The babysitter's plugin SHALL ask for it with the bus event `pi-gui:parent-command`. The app SHALL run the command in the thread's parent, and SHALL open that session first when it is not loaded.

#### Scenario: A babysitter wake-up makes the idle lead Ready and offers the merge card

- **WHEN** in the desktop app a lead in the monitor stage has settled with a fake `gh` that reports PR #21 open with a check in progress, so the lead is named "[CI] Ship it", the lead has started a PR Babysitter and is idle again, the fake `gh` is switched to report PR #21 open, not a draft, mergeable and with every check passed, and the babysitter's scheduled wake-up then fires and its run ends
- **THEN** the lead's title becomes "[Ready] Ship it" and the lead thread shows the card "PR #21 is ready. Merge it?"
- **AND** the model server received no request for the lead after the wake-up fired
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/babysitter-merge-refresh.spec.ts -g "a babysitter wake-up makes the idle lead Ready and offers the merge card" --repeat-each=3 --workers=3`

### Requirement: The lead's merge check command

The lifecycle plugin SHALL register the command `lifecycle-merge-check`. In an idle lead in the monitor stage, it SHALL do what the lead's monitor turn end does: re-check the pull request, store `ciPending` and `mergeReady`, rename the lead, and offer the merge card or send a workflow lead's `merge-approved`. A result whose task left monitor while `gh` ran SHALL change nothing. A busy lead SHALL ignore the command.

#### Scenario: The command names an idle lead by the pull request's checks

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the monitor stage with task name "ship it", the session holds the lead role, a fake `gh` first on `PATH` prints an open pull request with a check in progress, and the `lifecycle-merge-check` command handler is called with an idle context that has a UI; then the fake `gh` is switched to print the same pull request with that check failed and the handler is called again
- **THEN** after the first call the session name is "[CI] ship it", the stored task state has `ciPending` true and `mergeReady` false, and no card was offered
- **AND** after the second call the session name is "[Merge] ship it", the stored state has `ciPending` false and `mergeReady` false, and no card was offered
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "the merge check command names an idle lead by the pull request's checks"`

#### Scenario: The command merges a ready workflow lead's pull request with no card

- **WHEN** the same set-up runs with the `pi-gui-workflow-lead` flag set, a review log with no open blocking finding, and a fake `gh` that prints PR #21 open, not a draft, mergeable and with every check passed, and the command handler is called with an idle context that has a UI
- **THEN** the session name is "[Ready] ship it", the plugin sent one displayed `merge-approved` message that names PR #21 and triggers a turn, and no card was offered
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "the merge check command merges a ready workflow lead's pull request with no card"`

#### Scenario: The command changes nothing when the task left monitor while gh ran

- **WHEN** the set-up of the first scenario uses a fake `gh` that writes the task state `{ "stage": "review", "taskName": "ship it" }` and then prints a ready pull request, and the command handler is called with an idle context that has a UI
- **THEN** the stored task state is exactly `{ "stage": "review", "taskName": "ship it" }`, the session name is "[Review] ship it", no card was offered and no message was sent
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "the merge check command changes nothing when the task left monitor while gh ran"`

#### Scenario: A busy lead ignores the command

- **WHEN** the set-up of the first scenario uses a fake `gh` that records each call in a file and prints a ready pull request, and the command handler is called with a context whose `isIdle()` returns false
- **THEN** the fake `gh` was never called, the stored task state is unchanged, the session name is unchanged, and no card was offered
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "a busy lead ignores the merge check command"`
