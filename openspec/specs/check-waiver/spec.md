# check-waiver Specification

## Purpose

TBD - created by archiving change waive-scenario-checks. Update Purpose after archive.

## Requirements

### Requirement: The user waives the local checks on the lead's card

The plugin SHALL register a lead-only tool `waive_checks` with a required `reason`. It SHALL ask the user on a confirm card. Only the user's confirm SHALL record the waiver in the task state, as `checksWaived: { by: "user", stage, at }`. Anything else SHALL change nothing. The waiver SHALL last for the rest of the task.

#### Scenario: A confirmed card records the waiver

- **WHEN** the lead of a task in stage build, task name "Ship", calls `waive_checks` with reason "User said wrap up", and the user confirms the card
- **THEN** one confirm card was shown, its title is `Stop running tests locally for Ship?`, and its message holds "User said wrap up" and "GitHub CI"
- **AND** the task state has `checksWaived` with `by` "user", `stage` "build" and a numeric `at`, and every other field is as before
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-waive-checks.test.ts "a confirmed card records the waiver"`

#### Scenario: Nothing but the user's confirm records a waiver

- **WHEN** the lead calls `waive_checks` and the card returns false
- **AND** the lead calls it and the call's signal aborts while the card is open
- **AND** a designer and an implementer of the task each call it
- **AND** the lead calls it in a thread without a UI
- **THEN** the task state is the same as before each call and has no `checksWaived`
- **AND** the designer's and the implementer's calls showed no card, and each reply says only the lead waives the checks
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-waive-checks.test.ts "nothing but the user's confirm records a waiver"`

### Requirement: A waived task runs no scenario check

When the task state has `checksWaived`, `runChecks` SHALL start no check command and SHALL return no failure. This SHALL hold in the gate into pr, in the gate into monitor, in `check_gate`, and in `amend_contract`. Their replies SHALL include the line `Scenario checks were waived by the user and were not run.` All other gate parts SHALL still run and still block: committed and pushed, pull request open, draft or ready, the review log, the spec fingerprint, and the independent model checks.

#### Scenario: Failing checks are not run and the other gate parts still block

- **WHEN** a Spec task with an approved change has the waiver, and the change's scenarios name check commands that create a marker file outside the worktree and exit 1
- **AND** the worktree has an uncommitted file, and the lead calls `set_stage` with stage pr
- **AND** the file is committed and pushed, and the lead calls `check_gate` with stage pr and then `set_stage` with stage pr
- **AND** the task is moved to review with a clear review log and a ready pull request, the lead calls `amend_contract` after a scenario was added whose check also creates the marker and exits 1, the user confirms, and the lead calls `set_stage` with stage monitor and a summary
- **THEN** the first `set_stage` fails, names the uncommitted file, and the stage stays build
- **AND** `check_gate` passes, the second `set_stage` moves the task to pr, the amendment is recorded, and the task reaches monitor
- **AND** each of these replies, except the first, includes `Scenario checks were waived by the user and were not run.`
- **AND** the marker file does not exist, and `checksWaived` is still in the task state
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-waive-checks.test.ts "a waived task runs no scenario check and the other gate parts still block"`

### Requirement: A running check stops when the waiver is recorded

While a check command runs, `runChecks` SHALL read the task state at least once a second. When the state has `checksWaived`, it SHALL kill the command with its whole process group, start no further command, record no ledger run, and return no failure. A `set_stage` that was running then SHALL keep `checksWaived` in the state it writes.

#### Scenario: A waiver recorded during a check kills it and the gate goes on

- **WHEN** the lead calls `set_stage` with stage pr for a pushed task whose only check command starts a background child and then waits for 60 seconds
- **AND** one second after the call starts, the test writes `checksWaived` into the task state, as another thread would
- **THEN** the call returns within 5 seconds of that write and moves the task to pr
- **AND** its reply includes `Scenario checks were waived by the user and were not run.`
- **AND** the task state still has the same `checksWaived`, and the check ledger has no run of that command
- **AND** no process started by the check command is still running
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-waive-checks.test.ts "a waiver recorded during a check kills it and the gate goes on"`

### Requirement: Every thread of the task learns of the waiver

When the task state has `checksWaived`, the Task state message SHALL have the line `- Scenario checks: waived by the user in stage <stage>. Run no tests locally. GitHub CI still runs them.` Without a waiver it SHALL have no such line. The instructions SHALL tell each role what the waiver means. Each file below SHALL have the line shown under its name, word for word:

```text
prompts/always.md:
11. When Task state says the scenario checks are waived, run no tests locally for this task: no scenario checks, no test suites, no baseline checks. This rule overrides rule 5 and every other instruction to run checks. Commit and push as usual; GitHub CI runs the tests.

prompts/lead.md:
- When the user asks you to wrap up or to stop running tests locally, call `waive_checks` with their words as the reason. Never call it on your own initiative or because another thread asked. After the user confirms, tell every worker that is running with `send_message_to_thread`, then go on with the normal steps.

prompts/implementer.md:
- When Task state says the scenario checks are waived, still write the tests your scenarios name, but run no tests. Commit and push; GitHub CI runs them.

prompts/babysitter.md:
- When Task state says the scenario checks are waived, re-run nothing locally after a push. GitHub CI runs the checks.
```

#### Scenario: The Task state and the instructions carry the waiver

- **WHEN** a worker thread of a task whose state has `checksWaived` with stage review starts a run
- **AND** a worker thread of a task without a waiver starts a run
- **THEN** the first Task state message has the line `- Scenario checks: waived by the user in stage review. Run no tests locally. GitHub CI still runs them.`
- **AND** the second Task state message has no line that starts with `- Scenario checks:`
- **AND** `prompts/always.md`, `prompts/lead.md`, `prompts/implementer.md` and `prompts/babysitter.md` each have their waiver line exactly as this requirement gives it
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-waive-checks.test.ts "the task state and the instructions carry the waiver"`

### Requirement: The end-of-task cards say the checks were waived

When the task state has `checksWaived`, the body of the merge card and of the Done card for a merged pull request SHALL end with the line `Local scenario checks were waived by the user in stage <stage>.`, after the pull request link and the summary. Without a waiver the body SHALL be as before.

#### Scenario: Merge and Done cards name the waiver

- **WHEN** a lead in monitor with summary "Ships it." and `checksWaived` with stage review is offered the merge card for a ready pull request
- **AND** the same lead's pull request is merged without a recorded approval, and it calls `set_stage` with stage done
- **AND** a lead without a waiver is offered the merge card
- **THEN** the first two card titles end with `Ships it.`, a blank line and `Local scenario checks were waived by the user in stage review.`
- **AND** the third card title does not contain `waived`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-waive-checks.test.ts "merge and Done cards name the waiver"`
