## ADDED Requirements

### Requirement: Workers run checks through run_check, which shares the gate ledger

The lifecycle SHALL offer a tool `run_check` with one parameter `command`. It SHALL run the command with `bash -lc` in the worktree. It SHALL record the run in the gate ledger only when the code was clean and committed before the run and the tree is the same after it. A gate SHALL skip a command that `run_check` recorded as passing on the same code (ignoring `openspec/`).

#### Scenario: A worker's pass on clean committed code lets the gate skip the check

- **WHEN** an implementer thread calls `run_check` with a scenario's exact check command on clean, committed code, and the command passes
- **AND** a file under `openspec/` is then changed and committed
- **AND** the gate's `runChecks` then runs that scenario
- **THEN** the command ran once, in `run_check`
- **AND** the gate reports no failure for that scenario
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/run-check.test.ts "a worker's pass on clean committed code lets the gate skip the check"`

### Requirement: run_check accepts only scenario checks and named suites

`run_check` SHALL accept a command only when it exactly equals a scenario check command of the task's change, as the gates read them, or a command in the `suites` list of `openspec/lifecycle.json`. For any other command it SHALL run nothing, record nothing, and reply with the accepted commands. On clean, committed code, an accepted command that passed on the same code SHALL return that recorded pass without a run, and the reply SHALL say so.

#### Scenario: Uncommitted code, a tree that changed during the run, or another command records nothing

- **WHEN** `run_check` runs a scenario's check while the worktree has an uncommitted file
- **AND** `run_check` runs a scenario's check whose command commits a new file
- **AND** `run_check` is called with a command that is not a scenario check or a named suite
- **THEN** the ledger is unchanged after each call
- **AND** the first two calls ran their command, and the third ran nothing and its reply lists the scenario checks and the suites
- **AND** the gate's `runChecks` on the committed code afterwards runs the scenario check again
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/run-check.test.ts "uncommitted code, a changed tree or another command records nothing"`

### Requirement: A failing run stops older passes on the same code

`passedOnSameCode` SHALL decide by the newest recorded run of the command whose tree is the given tree or differs from it only under `openspec/`. The command passed on the same code only when that run's exit code is 0. A run that was stopped by its caller SHALL NOT be recorded.

#### Scenario: A failing run on the same code makes the next run and the gate run the check again

- **WHEN** `run_check` records a pass of a scenario's check on commit A
- **AND** a file under `openspec/` is changed and committed as commit B
- **AND** the ledger then holds a newer failing run of that command on commit B's tree
- **THEN** a `run_check` call with that command on commit B runs it again
- **AND** the gate's `runChecks` on commit B runs it again
- **AND** a `run_check` call with that command on commit A, checked out clean, runs it again
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/run-check.test.ts "a failing run on the same code makes the next run and the gate run the check again"`

### Requirement: A project names its own suites

`openspec/lifecycle.json` SHALL accept an optional `suites` field: a list of command strings. Entries that are not non-empty strings SHALL be ignored. A missing or unparsable file, or a missing field, SHALL give no suites. Suites SHALL be recorded and reused exactly like scenario checks, in Spec and Plan tasks. The plugin SHALL contain no suite, path or CI job name of a particular project.

#### Scenario: A suite or check that passed on the same code is returned without a new run

- **WHEN** `openspec/lifecycle.json` names a suite command and the code is clean and committed
- **AND** `run_check` runs that suite and it passes
- **AND** `run_check` is called with the suite again
- **AND** the gate's `runChecks` passes a scenario's check on the same code, and `run_check` is then called with that check
- **THEN** the suite command ran once and each scenario check command ran once
- **AND** the replies of the second suite call and of the check call say the pass was recorded on this code and the command did not run
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/run-check.test.ts "a suite or check that passed on the same code is returned without a new run"`

#### Scenario: The plugin names no project's suites, paths or CI

- **WHEN** the plugin's source, extensions and prompts are searched for pi-gui's suite commands, app paths and CI workflow file
- **THEN** nothing is found
- **Verified by:** `! grep -rnE "pnpm|apps/(desktop|ios)|ios\.mjs|ci\.yml|test:desktop-unit" plugins/lifecycle/src plugins/lifecycle/extensions plugins/lifecycle/prompts`

### Requirement: run_check has the gate's time limit

`run_check` SHALL run its command with the gate's check time limit, `CHECK_TIMEOUT_MS`. A run that hits the limit SHALL count as failed: it is recorded like any failing run, and the reply SHALL say the command failed because it timed out after the limit in minutes.

#### Scenario: A run that hits the time limit fails and names the limit

- **WHEN** `run_check` runs a scenario's check on clean, committed code and the command is killed by its timeout
- **THEN** the command was started with a timeout of `CHECK_TIMEOUT_MS`
- **AND** the reply says the command failed and timed out after 30 minutes
- **AND** the ledger records the run as failed, so a later gate on the same code runs the command again
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/run-check.test.ts "a run that hits the time limit fails and names the limit"`

### Requirement: Workers are told to use run_check, and pi-gui names its suites

`prompts/implementer.md` and `prompts/babysitter.md` SHALL each tell the worker to run scenario checks and the suites named in `openspec/lifecycle.json` with `run_check`, not bash. pi-gui's `openspec/lifecycle.json` SHALL name the suites `pnpm check`, `pnpm test:desktop-unit` and `pnpm e2e`.

#### Scenario: The worker prompts name run_check and pi-gui's suites are read by the plugin

- **WHEN** the test reads `prompts/implementer.md` and `prompts/babysitter.md`
- **AND** the plugin's suite reader reads the repository's `openspec/lifecycle.json`
- **THEN** each prompt contains `run_check` and `openspec/lifecycle.json`
- **AND** the reader returns exactly `pnpm check`, `pnpm test:desktop-unit` and `pnpm e2e`, in that order
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/run-check.test.ts "the worker prompts name run_check and pi-gui's suites are read by the plugin"`
