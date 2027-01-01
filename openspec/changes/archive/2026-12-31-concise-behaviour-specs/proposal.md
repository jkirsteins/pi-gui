## Why

People and agents read a project's specs to learn what the product does. Specs written under the lifecycle read like automated tests. They hold made-up fixture values, lists of input variants and long AND chains of unrelated cases. A bug fix often adds a regression scenario and leaves the wrong rule as it was. The specs are then long, brittle and hard to read.

## What Changes

- The designer's instructions hold the user's nine rules for concise behavioural contracts. The rules replace the similar line about the minimum viable contract.
- The independent design check fails a new or reworded scenario that reads as a test description. It also fails a regression scenario that stands in for an amended rule. The failure names the scenario and the reason.
- The independent amendment check asks the same about scenarios that an amendment adds or changes.
- The design check gets a list of the scenarios that are new or reworded, so old text that a change carries along does not fail.
- The `role-instructions` requirement "The prompts and checklists put scenario checks in tasks.md" changes. The main specs already hold it and its one scenario, "Rule 2, the role lines and the checklists name the mapping". This change corrects and rewords both:
  - Dropped: the rule that no file of the plugin's code contains the text "Verified by". The code must name that old check line, so that it can ignore the line when it compares scenarios.
  - Corrected: the requirement said that the amendment checklist names the `## Scenario checks` section. That checklist asks about each scenario's "Check:" line instead, as the scenario already said.
  - Reworded: the scenario says what agents are told. It no longer lists files and a function name.
  - Kept, with no change in behaviour: the shared rules, the implementer and babysitter instructions and the design checklist point to the `## Scenario checks` section of `tasks.md`. No prompt or checklist mentions `Verified by` lines.

## Not in this change

- Existing specs are not rewritten. A separate subtask of TASK-305 does that after this change is merged.
- No script counts words or AND lines.

## Impact

- `plugins/lifecycle/prompts/designer.md`, `plugins/lifecycle/src/gate-agent.ts`, `plugins/lifecycle/src/design-changes.ts`, `plugins/lifecycle/extensions/lifecycle.ts` and their tests.
- The rules and the check apply in every repository that uses the lifecycle.
