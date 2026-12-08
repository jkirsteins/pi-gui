## Why

In the review stage, the lead's instructions say only "Blocking findings go to the implementer." The lead often forwards the findings almost word for word. Sometimes it leaves design choices open, such as "decide whether by process group, tree walk, or both".

The implementer runs on a cheaper model (`claude-sonnet-5-5`, medium effort). It works best from a clear plan with no open choices. Today nobody checks a finding before the code changes. Nobody looks for a simpler design that removes the problem.

A strong model should decide each fix, and the cheaper model should make the edits. The existing designer thread runs on Opus at high effort and already knows the change. It does this first pass.

## What Changes

- The lead sends BLOCKING findings to the existing designer thread, not to the implementer.
- The designer checks each finding against the code. It refutes the finding with evidence, or it accepts it. For each accepted finding, it looks for a simpler design and writes a fix plan with no open choices.
- The designer writes the plans in a `## Review fix round <N>` section at the end of the change's `tasks.md`. In a Plan task, it writes them at the end of the plan file.
- The lead points the implementer at that section. The implementer follows the plan and picks no other approach.
- Refuted findings go to the reviewer's second pass with the designer's reasons. The reviewer withdraws each one or keeps it. A kept finding goes to the user. The lead does not decide it. No finding is dropped silently.
- A fix that changes a scenario goes back through design. The user approves the changed contract again.
- From build onwards, the edit guard refuses the designer's edits to the change's delta specs. The user approved them, and today no gate checks them again after the PR gate.
- The designer writes the minimum viable contract: the fewest requirements and scenarios that cover the change, and one test per behaviour. It writes everything it produces in simplified technical English.
- These stay the same: at most 2 fix rounds, the reviewer's scoped second pass, notes go to the backlog, and what counts as BLOCKING. PR gate failures in build and CI failures still go to the implementer. `roles.json` and the role code do not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: the lead, designer, reviewer and implementer instructions get the review triage flow. The designer gets the writing rules.
- `edit-guard`: the designer may not edit the change's delta specs after the design is approved.

## Impact

- `plugins/lifecycle/prompts/lead.md` (Review section), `designer.md`, `reviewer.md` (second pass), `implementer.md`.
- `plugins/lifecycle/src/guard.ts` (new rule) and `plugins/lifecycle/extensions/lifecycle.ts` (refusal reason).
- Tests in `plugins/lifecycle/test/prompts.test.ts` and `plugins/lifecycle/test/guard.test.ts`.
