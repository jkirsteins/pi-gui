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

### Requirement: The lead delegates the design and edits no files

The lead's instructions SHALL say that the lead never changes files, including through bash. Their Design section SHALL have the lead start one designer, give it every decision from discuss, and send gate failures and the user's rejections back to that same designer thread, and SHALL NOT have the lead write the change's files itself.

#### Scenario: The lead's instructions hand the design to a designer

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** they say the lead never changes files, including through bash; the Design section starts a designer with the `Role: designer` header, gives it the decisions from discuss, sends gate failures and rejections back to the same designer thread, and does not tell the lead to write the change's files
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead starts a designer and never edits files itself"`

### Requirement: The implementer does the lead's former file work

The lead's instructions SHALL tell the lead to have the implementer write the pull request description and mark the pull request ready after the PR gate passes, and to have the implementer archive the change (`openspec archive <name> -y`) as the last commit of the pull request and push it once no blocking review finding is open.

#### Scenario: PR description and archive go to the implementer

- **WHEN** the lead's instructions are read
- **THEN** the PR section has the implementer write the pull request description and run `gh pr ready`, and the Review section has the implementer run `openspec archive` as the last commit and push
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead has the implementer write the PR description and archive the change"`

### Requirement: Designer instructions

The plugin SHALL have designer instructions (`plugins/lifecycle/prompts/designer.md`) that tell the designer to test assumptions in spikes, write the change with every scenario's check, keep to `openspec/` without committing, pass `check_gate` for build, and take questions to the lead instead of guessing.

#### Scenario: The designer's instructions cover its whole job

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it starts with `# Your role: designer` and covers spikes outside the worktree, the OpenSpec CLI, the "Verified by" line, editing only `openspec/`, not committing, `check_gate` for build, questions to the lead, and reporting with `send_message_to_thread`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer instructions cover spikes, verified-by lines, check_gate build and reporting to the lead"`

### Requirement: The shared rules say who edits what

The rules shown to every role (`plugins/lifecycle/prompts/always.md`) SHALL say that the lead edits no files and that the designer edits only `openspec/` in the worktree.

#### Scenario: Edit rules by role in the shared rules

- **WHEN** `plugins/lifecycle/prompts/always.md` is read
- **THEN** it says the lead edits no files and the designer edits only `openspec/`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the shared rules say the lead edits no files and the designer edits only the spec"`
