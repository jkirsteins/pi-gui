## MODIFIED Requirements

### Requirement: Every check passes when run again

The system SHALL run the check command that the change's `tasks.md` maps to each scenario before a pull request is marked ready, and SHALL refuse when any command fails, naming the scenario and showing the output. A command SHALL NOT run again when the check ledger shows it passed on the same code: the worktree is clean, and HEAD's tree differs from the recorded tree only under `openspec/`.

#### Scenario: All checks pass

- **WHEN** everything is pushed and every check exits zero
- **THEN** the gate passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build passes when everything is pushed and every check passes"`

#### Scenario: A failing check blocks the gate

- **WHEN** one scenario's check exits non-zero
- **THEN** the gate fails, names that scenario and shows the check's output
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build fails on the scenario whose check fails and shows its output"`

#### Scenario: A shared check runs once

- **WHEN** two scenarios name the same command
- **THEN** the command is run once
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the same check command is run once even when several scenarios share it"`

#### Scenario: A check that passed on the same code is not run again

- **WHEN** in a clean worktree of a git repository whose branch is pushed and whose pull request is open, the pr gate passes for a change `x` with one scenario
- **AND** the pr gate runs again with nothing changed, then the review log is cleared, the pull request is marked ready, and the monitor gate runs
- **AND** the change folder is moved to `openspec/changes/archive/2026-01-01-x/` in a commit that changes nothing else, it is pushed, and the monitor gate runs again
- **THEN** the scenario's check ran exactly once, in the first pr gate, and every gate passed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "a check that passed on the same tree is not run again by the pr or monitor gate"`

### Requirement: The approved spec is pinned

The system SHALL record a fingerprint of the change's contract on design approval, and SHALL refuse to leave the build stage when the contract no longer matches it. The contract is the delta specs, the review bar and the mappings in `tasks.md`. The approved copy SHALL hold all three. An edit that only changes whitespace SHALL NOT change the fingerprint, unless it changes which command a scenario maps to. Any other change to the contract SHALL change it.

#### Scenario: A check is weakened after approval

- **WHEN** after approval the command that `tasks.md` maps to a scenario is edited, and nothing else changes
- **AND** in a second case `tasks.md` has a mapping of a scenario and, separated by blank lines, an indented mapping of the same scenario that the gates do not read, and after approval only their indentation is swapped
- **THEN** in both cases the fingerprint changes, and the build gate fails and says the specs changed after approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build fails when a mapped check command changed after the design was approved"`

#### Scenario: Ticking off tasks does not break the approval

- **WHEN** after approval a task in `tasks.md` is ticked, a task is added above the `## Scenario checks` section, and a `## Review fix round 1` section is added after it that holds a line in the form of a scenario mapping
- **THEN** the fingerprint is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the spec fingerprint ignores tasks.md outside its scenario checks"`

#### Scenario: Formatting the spec does not break the approval

- **WHEN** after approval a delta spec gets a blank line after every heading, trailing spaces, and one sentence wrapped onto two lines, as a formatter would do
- **THEN** the fingerprint is unchanged and the build gate does not say the specs changed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the spec fingerprint ignores whitespace and blank lines"`

#### Scenario: A wording change still breaks the approval

- **WHEN** after approval one word in a scenario's THEN line is replaced
- **THEN** the fingerprint changes and the build gate says the specs changed after approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the spec fingerprint changes when a scenario's wording changes"`
