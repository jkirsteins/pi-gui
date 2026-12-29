## Why

A spec should describe how the product behaves. Today every scenario also carries a `- **Verified by:**` line with a test command. That puts test commands, test file names and internal names into the specs that merge into `openspec/specs`. OpenSpec's own guidance keeps execution details in `design.md` or `tasks.md`, and so do Spec Kit and Kiro. The user decided that scenarios describe behaviour only, and that the check commands live with the change's plan. The checks still run automatically and still gate every stage. Only where the commands are written changes.

## What Changes

- Delta specs carry no check commands. The change's `tasks.md` gets a `## Scenario checks` section. It maps each scenario, keyed by capability, requirement and scenario name, to one check command.
- The design gate reads the commands from that section. It fails when a scenario has no command or two, or when the section maps a scenario that does not exist. A `Verified by` line in a delta spec no longer counts.
- The pr and monitor gates and `amend_contract` run the mapped commands, also for an archived change.
- The approval card shows each scenario with its mapped command.
- The mapping is part of the approved contract: the fingerprint, the approved copy and the amendment inputs cover it. Ticking task boxes and adding review fix rounds do not count as edits.
- The shared rules, the role prompts and the gate checklists describe the mapping instead of `Verified by` lines.
- `plugins/lifecycle/bin/check-specs.mjs`, its test and the `spec-checks` capability are removed.
- Every `Verified by` line in `openspec/specs` (1,593 lines in 113 specs) is deleted. The scenarios and the tests stay.

Out of scope: rewriting scenarios as concise behavioural contracts (TASK-305.18).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `design-gate`: checks come from the `## Scenario checks` section of `tasks.md`; the card shows them; main specs carry no checks.
- `build-gate`: the pr gate runs the mapped commands; the fingerprint covers the mapping.
- `contract-amendments`: a changed mapping counts as a changed scenario, and the amendment model gets the approved mapping.
- `role-instructions`: the prompts describe the mapping instead of `Verified by` lines.
- `spec-checks`: removed.

## Impact

- `plugins/lifecycle/src/spec.ts`, `gates.ts`, `ask.ts`, `amend.ts`, `design-changes.ts`, `gate-agent.ts`.
- `plugins/lifecycle/prompts/always.md`, `designer.md`, `implementer.md`, `babysitter.md`, `reviewer.md`.
- `plugins/lifecycle/bin/check-specs.mjs` and `plugins/lifecycle/test/check-specs.test.ts` are deleted.
- Tests under `plugins/lifecycle/test/` whose fixtures carry `Verified by` lines.
- All 113 files under `openspec/specs/`.
- Spec tasks that are in flight with old-format changes. See Transition in `design.md`.
