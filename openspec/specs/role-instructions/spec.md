# role-instructions Specification

## Purpose

TBD - created by archiving change drop-verifier-role. Update Purpose after archive.

## Requirements

### Requirement: The PR gate is the only re-run of the checks in build

The lead's instructions SHALL tell the lead, when the implementer reports that its scenarios pass, to call `set_stage` with `stage: "pr"` next, and to send a failing gate's output back to the implementer. They SHALL NOT tell the lead to start a verifier, to call `check_gate` for `pr` before `set_stage`, or to re-run the scenario checks itself.

#### Scenario: The implementer's report goes straight to the PR gate

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** the Build section says that after the implementer reports, the next step is `set_stage` with `stage: "pr"`, and that a failing gate goes back to the implementer with its output
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead goes from the implementer's report straight to set_stage pr"`

#### Scenario: The lead does not run the checks twice

- **WHEN** the lead's instructions are read
- **THEN** they say not to call `check_gate` for `pr` before `set_stage`, and not to re-run the scenario checks, because `set_stage` runs them
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead does not run check_gate for pr or re-run the checks before set_stage pr"`

### Requirement: No instructions mention a verifier

No role's instructions SHALL mention a verifier, and the plugin SHALL have no verifier prompt file.

#### Scenario: No verifier anywhere in the prompts

- **WHEN** every file in `plugins/lifecycle/prompts/` is read
- **THEN** none contains the word "verifier" in any letter case, and `plugins/lifecycle/prompts/verifier.md` does not exist
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "no prompt mentions a verifier and there is no verifier prompt"`

### Requirement: The reviewer judges the tests once

The reviewer's instructions SHALL make its one full review also judge, for each scenario of the change, whether the test or command in its "Verified by" line really proves the scenario. A check that cannot fail, or that tests something weaker than the scenario's WHEN and THEN, SHALL be a BLOCKING finding. The instructions SHALL tell the reviewer not to re-run the change's checks, and to run a test only to reproduce a finding.

#### Scenario: A weak test is a blocking finding

- **WHEN** the reviewer's instructions (`plugins/lifecycle/prompts/reviewer.md`) are read
- **THEN** the first pass includes judging each scenario's "Verified by" check against the scenario's WHEN and THEN, and a check that cannot fail or tests something weaker is listed as BLOCKING
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer judges each scenario's test and a weak test is blocking"`

#### Scenario: The reviewer does not re-run the checks

- **WHEN** the reviewer's instructions are read
- **THEN** they say the PR gate already ran the change's checks, that the reviewer does not re-run them, and that it runs a test only to reproduce a finding
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer does not re-run the change's checks except to reproduce a finding"`

### Requirement: The lead leaves archiving to the app

The lead's instructions for the Done stage SHALL tell it to report what was merged and SHALL NOT tell it to ask the user about archiving, to call `archive_child_threads`, or to tell the user to archive the lead thread from the sidebar. They SHALL say that the app offers the user to archive the task when the lead's turn ends.

#### Scenario: Done step without archive questions

- **WHEN** the lead's Done instructions are read
- **THEN** they do not mention `archive_child_threads`, archiving worker threads, or archiving from the sidebar, and they say the app offers to archive the task
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's Done step leaves archiving to the app"`
