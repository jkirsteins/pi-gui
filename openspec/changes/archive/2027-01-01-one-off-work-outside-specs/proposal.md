## Why

Some work is done once and changes nothing that the product does: a release, a README section, a one-time confirmation. The lifecycle forces this work into specs today. The design gate refuses a change without scenarios, and the independent design check wants a scenario for everything the proposal names. The specs then hold rules that are no longer about the product once the work is done.

## What Changes

- One-off work is an ordinary task in `tasks.md`. It gets no requirement and no scenario. The implementer does it, runs a command that proves it where one exists, and reports the result. No gate checks it.
- A change that is only one-off work can have no specs. It uses OpenSpec's own marker, `skip_specs: true`, and gives the reason in a `## No specs` section of `proposal.md`. The design gate refuses the marker without a reason.
- The approval card says plainly that such a change has no specs, and shows the reason. There is no extra card.
- The independent design check refuses one-off work that is written as a requirement or a scenario. It refuses a change to product behaviour that has no scenario, also when the change is marked as having no specs. The independent amendment check refuses one-off work in scenarios too.
- The instructions of the agents say the same.

## How the check is tested: your choice

The unit tests cannot show how the real model judges. An eval measured that during design, and `design.md` holds the results. The eval stays in the repository as a script that is run by hand, not in CI and not in a gate, because the checklist text and the model change often. The alternative is to keep only the recorded results, with no script to maintain. To get the alternative, say so instead of confirming.

## Not in this change

- Existing specs are not cleaned up. TASK-305.20 does that.
- The known false refusal of old scenarios that a change carries along (TASK-562) is not fixed.

## Impact

- `plugins/lifecycle/src/`: `spec.ts`, `gates.ts`, `ask.ts`, `design-changes.ts`, `gate-agent.ts`, and their tests.
- `plugins/lifecycle/prompts/`: `always.md`, `designer.md`, `implementer.md`, `lead.md`, `reviewer.md`.
- `plugins/lifecycle/test/live/`: the eval script and its cases.
- The rules apply in every repository that uses the lifecycle.
