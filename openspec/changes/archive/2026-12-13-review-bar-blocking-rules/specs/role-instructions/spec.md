## ADDED Requirements

### Requirement: Review uses one set of blocking rules

The reviewer, lead and designer instructions (`plugins/lifecycle/prompts/`) SHALL state the same blocking rules, word for word. A finding SHALL be BLOCKING only on changed lines, and only as a shown defect, a precise code argument, a check gap inside the review bar shown by a run, a security problem, or a named repository rule. Everything else SHALL be a NOTE. The open "weaker than the scenario" rule SHALL be gone.

#### Scenario: The same blocking rules in three prompts

- **WHEN** the first pass of `reviewer.md`, the Review section of `lead.md` and the "Review findings" section of `designer.md` are read
- **THEN** each contains these lines, word for word, as consecutive lines:

```
- A finding is BLOCKING only if it is on lines this pull request changed and it meets one of these rules:
  1. A demonstrated defect: a failing test, or a run that reproduces it.
  2. A precise code argument that names a reachable trigger, the invariant it breaks and the material consequence. This covers defects such as races and data loss that a run cannot show.
  3. A check that misses a failure the review bar covers, shown by running the check against that failure. A Plan task has no review bar, so this rule does not apply there.
  4. A security problem.
  5. A rule from the repository's instructions that the change breaks. Name the rule.
- Everything else is a NOTE, including a mutation outside the review bar.
```

- **AND** `reviewer.md` does not contain "tests something weaker than the scenario", and `lead.md` does not contain "its check does not prove it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer, the lead and the designer state the same blocking rules"`

### Requirement: The designer justifies each accepted finding

The designer's instructions SHALL tell it to accept a review finding only when the finding meets one of the blocking rules, and to name that rule. They SHALL tell it to refute a finding that meets no rule.

#### Scenario: The designer names the rule of each accepted finding

- **WHEN** the "Review findings" section of `designer.md` is read
- **THEN** one line says to accept a finding only when it meets one of the blocking rules, to name the rule in the finding's fix plan task and in the report, and to refute a finding that meets no rule, such as a mutation outside the review bar, giving the closest rule and what the finding lacks
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer names the blocking rule of each accepted finding and refutes the rest"`

### Requirement: The reviewer judges checks against the review bar

The reviewer's instructions SHALL make its one full review judge each scenario's "Verified by" check against the review bar in the change's `design.md`. What the bar leaves out SHALL be an accepted risk. A check gap SHALL be BLOCKING only when the reviewer ran the check against a failure the bar covers and the check still passed. The instructions SHALL tell the reviewer not to re-run the change's checks, and to run a test only to reproduce a finding.

#### Scenario: Checks are judged against the review bar

- **WHEN** the first pass of the reviewer's instructions (`plugins/lifecycle/prompts/reviewer.md`) is read
- **THEN** one line says to judge each scenario's "Verified by" check against the review bar in the change's `design.md`, that what the bar leaves out is an accepted risk, and that a check gap is BLOCKING only under rule 3, after the reviewer ran the check against a failure the bar covers and it still passed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer judges each check against the review bar"`

#### Scenario: The reviewer does not re-run the checks

- **WHEN** the reviewer's instructions are read
- **THEN** they say the PR gate already ran the change's checks, that the reviewer does not re-run them, and that it runs a test only to reproduce a finding
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer does not re-run the change's checks except to reproduce a finding"`

### Requirement: The reviewer names the rule and evidence of each blocking finding

The reviewer's instructions SHALL require every BLOCKING finding to name the blocking rule it meets and to give its evidence. For a demonstrated defect or a check gap, the evidence is the command that was run and its result. For a code argument, it is the trigger, the broken invariant and the consequence.

#### Scenario: Rule and evidence

- **WHEN** the reviewer's instructions are read
- **THEN** one line says each BLOCKING finding names the rule it meets and gives its evidence: for rule 1 or 3 the command that was run and its result, for rule 2 the trigger, the invariant it breaks and the consequence
- **AND** the instructions do not contain "only reasoned from the code"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer names the blocking rule and the evidence of each blocking finding"`

## MODIFIED Requirements

### Requirement: Designer instructions

The plugin SHALL have designer instructions (`plugins/lifecycle/prompts/designer.md`) that tell the designer to test assumptions in spikes, write the change with every scenario's check, keep to `openspec/` without committing, pass `check_gate` for build, and take questions to the lead instead of guessing. In a Spec task, they SHALL tell the designer to write `design.md` with a `## Review bar` section that says what the checks prove and what they leave out.

#### Scenario: The designer's instructions cover its whole job

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it starts with `# Your role: designer` and covers spikes outside the worktree, the OpenSpec CLI, the "Verified by" line, editing only `openspec/`, not committing, `check_gate` for build, questions to the lead, and reporting with `send_message_to_thread`
- **AND** one line says that in a Spec task `design.md` has a `## Review bar` section, which says what the scenario checks prove and what they leave out, that what they leave out is an accepted risk, and that the user approves the bar with the design
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer instructions cover spikes, verified-by lines, check_gate build and reporting to the lead"`

## REMOVED Requirements

### Requirement: The reviewer judges the tests once

**Reason**: Its rule "a check that tests something weaker than the scenario is BLOCKING" has no upper bound and caused verification creep.

**Migration**: "The reviewer judges checks against the review bar" replaces it and keeps the rule about not re-running checks.

### Requirement: The reviewer states how each blocking finding was shown

**Reason**: "Run or reasoned" let a reasoned finding block without naming a rule.

**Migration**: "The reviewer names the rule and evidence of each blocking finding" replaces it.
