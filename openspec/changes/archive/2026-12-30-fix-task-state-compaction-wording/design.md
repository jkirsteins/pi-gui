## Context

`plugins/lifecycle/test/lifecycle-task-state-message.test.ts` stores the design-stage message in a variable named `first`. After the compaction it compares the new message with that one. The spec text copied the word "first", but in the scenario the first message is the discuss one.

## Decision

Change only the words "equal to the first one". The delta copies the whole requirement, with both scenarios, because archiving replaces the whole requirement.

The copy is the text on `origin/jk`, which has no `Verified by` lines: `jk` moved the checks to `tasks.md` (change `move-scenario-checks-to-tasks`). This branch started before that, so the implementer merges `origin/jk` first.

## Tested assumptions

Tested on 2026-12-30 in a scratch clone of `origin/jk` at `6e0a2c7c5`:

- The app sends the design message after the compaction. The scenario's existing check passed with no code or test change (exit 0). The check of the other scenario passed too (exit 0).
- Archiving this change alters exactly one line under `openspec/specs/`: the reworded step.

## Review bar

The checks prove the logic of the lifecycle plugin: when it sends the Task state message, and which one. They do not prove the wording of the spec; a reader compares the wording with the test. No user interface is involved.
