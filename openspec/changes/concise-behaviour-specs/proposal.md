## Why

People and agents read a project's specs to learn what the product does. Specs written under the lifecycle read like automated tests. They hold made-up fixture values, lists of input variants and long AND chains of unrelated cases. A bug fix often adds a regression scenario and leaves the wrong rule as it was. The specs are then long, brittle and hard to read.

## What Changes

- The designer's instructions hold the user's nine rules for concise behavioural contracts. The rules replace the similar line about the minimum viable contract.
- The independent design check fails a new or reworded scenario that reads as a test description. It also fails a regression scenario that stands in for an amended rule. The failure names the scenario and the reason.
- The independent amendment check asks the same about scenarios that an amendment adds or changes.
- The design check gets a list of the scenarios that are new or reworded, so old text that a change carries along does not fail.
- The plugin's code may name the old `Verified by` check line, so that it can ignore that line when it compares scenarios. Prompts and checklists still may not mention it.

## Not in this change

- Existing specs are not rewritten. A separate subtask of TASK-305 does that after this change is merged.
- No script counts words or AND lines.

## Impact

- `plugins/lifecycle/prompts/designer.md`, `plugins/lifecycle/src/gate-agent.ts`, `plugins/lifecycle/src/design-changes.ts`, `plugins/lifecycle/extensions/lifecycle.ts` and their tests.
- The rules and the check apply in every repository that uses the lifecycle.
