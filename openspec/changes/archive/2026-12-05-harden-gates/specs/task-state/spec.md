## ADDED Requirements

### Requirement: An approved task is tied to its change

The system SHALL refuse to switch a task to a different OpenSpec change from the build stage onwards, and SHALL keep the fingerprint of the approved spec in the task state.

#### Scenario: Swapping the change after approval

- **WHEN** a task in build or later is given a different change name
- **THEN** the request is refused and says to go back to design
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "the change cannot be swapped once the design is approved"`

#### Scenario: Fingerprint in state

- **WHEN** state is written with the approved spec's fingerprint
- **THEN** it is read back
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a state file can carry the fingerprint of the approved spec"`

### Requirement: Pull request base

The system SHALL take the branch pull requests target from `openspec/lifecycle.json` when the repository has one, otherwise from the branch the primary checkout is on, and SHALL give no base when the primary checkout is detached.

#### Scenario: Pinned base

- **WHEN** `openspec/lifecycle.json` names the base "jk" and the primary checkout is on "main"
- **THEN** the base is "jk", and without the file it is "main"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "the pull request base comes from the repository's lifecycle file when it has one"`

#### Scenario: Detached primary checkout

- **WHEN** the primary checkout's branch reads "HEAD" or is empty
- **THEN** there is no base
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a detached primary checkout gives no base instead of the word HEAD"`
