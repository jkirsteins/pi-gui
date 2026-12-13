## Why

Lifecycle tasks in other projects spend most of their time in review rounds. The cause is verification creep. The reviewer breaks the code in a new way of its own (a mutation), sees a scenario's check still pass, and files a BLOCKING finding. The designer accepts nearly every finding. Each fix adds lines that the next pass attacks. In one real task, a cosmetic label fade ended up needing a simulator test that measures pixel brightness on screen.

The open door is one line in `plugins/lifecycle/prompts/reviewer.md`: "A check that cannot fail, or that tests something weaker than the scenario, is BLOCKING." Nothing bounds "weaker".

The user decided two things. First, how much the checks prove is fixed at design time, in a review bar that the user approves with the design. Second, a finding is a NOTE by default. It blocks only under five named rules.

Backlog: TASK-305.15 (source), under the epic TASK-305.

## What Changes

- A Spec task's `design.md` is required and has a `## Review bar` section. The bar says what the scenario checks prove and what they leave out. Anything left out is an accepted risk.
- The design gate fails when `design.md` or its review bar is missing or blank. `amend_contract` does not require a bar, so a task approved before this change can still amend its contract.
- The design approval card shows the review bar.
- The approved contract includes the review bar. An edit to the bar after approval is detected like an edit to an approved spec, through the same fingerprint: the pr gate refuses it (the monitor gate uses the same fingerprint), and `amend_contract` shows the bar's diff and records the new bar. Other parts of `design.md` stay outside the approved contract.
- The reviewer, the lead and the designer state the same blocking rules. A finding blocks only on lines the pull request changed, and only as a demonstrated defect, a precise code argument, a check gap inside the review bar shown by a run, a security problem, or a named repository rule. Everything else, including a mutation outside the bar, is a NOTE.
- The reviewer judges checks against the review bar, not against an open "weaker than the scenario" test. Each BLOCKING finding names its rule and evidence.
- The designer names the blocking rule of each finding it accepts, and refutes a finding that meets no rule.
- The designer writes `design.md` with a review bar in every Spec task.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `design-gate`: the gate needs a review bar, the approval card shows it, and the approved contract includes it.
- `contract-amendments`: an amendment can change the review bar, and the card shows the bar's diff.
- `role-instructions`: the reviewer, lead and designer share the blocking rules, the reviewer judges checks against the bar, and the designer writes the bar and justifies each accepted finding.

## Impact

- `plugins/lifecycle/src/gates.ts`, `src/spec.ts`, `src/ask.ts`, `src/design-changes.ts`, `src/amend.ts` and `extensions/lifecycle.ts`.
- `plugins/lifecycle/prompts/reviewer.md`, `lead.md` and `designer.md`.
- Test fixtures that approve a Spec design need a `design.md` with a review bar. The shared test harness writes a default one.
- Plan tasks are unchanged, except that the blocking rules apply to their review too.
