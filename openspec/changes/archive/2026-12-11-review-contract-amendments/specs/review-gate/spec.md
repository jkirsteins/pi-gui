## ADDED Requirements

### Requirement: Monitor needs the approved contract

The system SHALL refuse to enter the monitor stage while a Spec task's delta specs do not match the fingerprint the user approved. It SHALL read the change from `openspec/changes/<name>/`, or, when that folder is gone after the archive commit, from the newest `openspec/changes/archive/<date>-<name>/`. The failure SHALL name `amend_contract`. A task with no approved fingerprint SHALL skip this check.

#### Scenario: Changed specs block monitor, archived specs do not

- **WHEN** the design of a Spec task with the change `x` is approved through `set_stage` with stage build, the task is set to review with review clear, and its work is committed and pushed to a pull request that is open and not a draft
- **AND** the lead calls `set_stage` with stage monitor four times: after one word in `x`'s delta spec was changed and pushed; after that word was restored and the folder `openspec/changes/x/` was deleted and pushed; after the folder was restored as `openspec/changes/archive/2026-01-01-x/` with that one word changed again, and pushed; and after the word was restored in the archived folder and pushed
- **THEN** the first call is refused, names `amend_contract`, and leaves the stage at review
- **AND** the second call is refused, says the change `x` was not found, and leaves the stage at review
- **AND** the third call is refused, names `amend_contract`, and leaves the stage at review
- **AND** the fourth call passes and moves the task to monitor
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-monitor.test.ts "set_stage monitor refuses specs that differ from the approved ones, also after archiving"`

### Requirement: Monitor runs every check on the final code

Before a Spec task enters the monitor stage, the system SHALL run the check of every scenario of the change, skipping a command that passed on the same code by the rule of the build gate. A command shared by several scenarios SHALL run once. The gate SHALL fail when a check fails, naming the scenario and showing the output. A Plan task SHALL run no checks.

#### Scenario: A code change since the pr gate runs every check again

- **WHEN** in a clean, pushed worktree the pr gate passes for a change `x` whose two scenarios share one check and a third scenario has another check
- **AND** a review fix commits a change to a file under `src/`, it is pushed, the review log is cleared and the pull request is marked ready
- **AND** the monitor gate runs
- **THEN** each of the two check commands ran exactly once in the monitor gate, the gate passes, and the ledger has a passing entry for each command with the new tree hash of HEAD
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "monitor runs every check again after the code changed"`

#### Scenario: An unchanged scenario whose check now fails blocks monitor

- **WHEN** in a clean, pushed worktree the pr gate passes for a change `x` whose scenario "still holds" has the check `grep -q ok src/a.ts`
- **AND** a review fix that does not touch the specs commits `src/a.ts` without the word `ok`, it is pushed, the review log is cleared and the pull request is marked ready
- **AND** the monitor gate runs
- **THEN** the gate fails, names the scenario "still holds" and shows the check's command
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "monitor refuses when an unchanged scenario's check now fails"`
