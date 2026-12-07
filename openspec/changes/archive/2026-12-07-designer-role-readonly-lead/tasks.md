## 1. Designer role

- [x] 1.1 Add `designer` to `ROLES` (after lead), label "Designer", and a `designer` entry in `plugins/lifecycle/roles.json` (`claude-bridge/claude-opus-5-5`, effort high).
- [x] 1.2 Update `test/roles.test.ts`: include the designer in the Opus and bridge tests, rename the role-list test to "the roles are lead, designer, implementer, reviewer and babysitter, with no verifier", add "the designer runs on Opus with high effort by default".

## 2. Role-aware edit guard

- [x] 2.1 Write the new tests in `test/guard.test.ts` first ("the lead cannot edit any file at any stage, inside or outside the worktree", "the designer can edit only openspec/ in the worktree, at every stage") and adapt the existing ones to the new signature, keeping their names.
- [x] 2.2 Give `editAllowed` the thread's role and implement the rules from design.md.
- [x] 2.3 Pass the assignment's role from the `tool_call` handler in `extensions/lifecycle.ts`, with refusal reasons for the lead (naming the designer and the implementer) and the designer (naming `openspec/`).
- [x] 2.4 Add `test/role-guard.test.ts` using the fake `pi` harness pattern from `test/backlog-task.test.ts`, with the tests named in the specs (lead blocked, designer held to the spec, implementer edits code in build, designer brief gets designer instructions).

## 3. Instructions

- [x] 3.1 Write `prompts/designer.md`.
- [x] 3.2 Rewrite `prompts/lead.md`: read-only intro (no edits, including through bash), Design section that starts and drives one designer, PR section that has the implementer write the description and run `gh pr ready`, Review section that has the implementer archive the change. Keep the Build section lines that existing prompt tests match.
- [x] 3.3 Update rule 4 of `prompts/always.md` with the role edit rules.
- [x] 3.4 Add the prompt tests named in the role-instructions spec to `test/prompts.test.ts`.

## 4. Checks

- [x] 4.1 `cd plugins/lifecycle && npm test` passes, plus the repository's baseline checks.
