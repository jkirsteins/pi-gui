## MODIFIED Requirements

### Requirement: Monitor runs every check on the final code

Before a task enters the monitor stage, the system SHALL run the check of every scenario of the change, skipping a command that passed on the same code by the rule of the build gate. A command shared by several scenarios SHALL run once. The gate SHALL fail when a check fails, naming the scenario and showing the output.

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

