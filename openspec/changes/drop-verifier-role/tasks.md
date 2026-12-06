# Tasks

## 1. Remove the verifier role

- [ ] 1.1 Write the failing tests in `plugins/lifecycle/test/roles.test.ts`: "the roles are lead, implementer, reviewer and babysitter, with no verifier" and "a verifier brief is refused as an unknown role". Replace `verifier` with another role in the existing tests that use it only as a sample role, and drop it from the role loops in "the implementer runs on Sonnet and every other role on Opus" and "every role runs through the Claude Code bridge, so usage counts against the plan".
- [ ] 1.2 Remove `verifier` from `ROLES` and `ROLE_LABELS` in `plugins/lifecycle/src/roles.ts` and from `plugins/lifecycle/roles.json`.
- [ ] 1.3 Write the failing test "a thread that saved a removed role stays blocked and never becomes a lead" in `plugins/lifecycle/test/assign.test.ts`, and update the existing tests there that use `verifier` as a sample role.
- [ ] 1.4 Make `toAssignment` in `plugins/lifecycle/src/assign.ts` return `{ kind: "blocked", error }` for a saved role string that is not in `ROLES`, with an error that names the role.

## 2. Role instructions

- [ ] 2.1 Create `plugins/lifecycle/test/prompts.test.ts` with the five tests named in `specs/role-instructions/spec.md`, and see them fail on the current prompts.
- [ ] 2.2 Delete `plugins/lifecycle/prompts/verifier.md`.
- [ ] 2.3 Rewrite the Build and PR sections of `plugins/lifecycle/prompts/lead.md`: after the implementer reports, call `set_stage` with `stage: "pr"`; send a failing gate's output to the implementer; do not call `check_gate` for `pr` first and do not re-run the checks. In the Review section, add "or its check does not prove it" to the blocking criteria.
- [ ] 2.4 Update `plugins/lifecycle/prompts/reviewer.md`: the first pass judges each scenario's "Verified by" check against its WHEN and THEN, and a check that cannot fail or tests something weaker is BLOCKING; do not re-run the change's checks, because the PR gate ran them; run a test only to reproduce a finding.

## 3. Spec fingerprint

- [ ] 3.1 Write the failing test "the spec fingerprint ignores whitespace and blank lines" and the test "the spec fingerprint changes when a scenario's wording changes" in `plugins/lifecycle/test/gates.test.ts`.
- [ ] 3.2 Collapse whitespace runs to one space and trim each delta spec file's text before hashing in `specFingerprint` (`plugins/lifecycle/src/gates.ts`).

## 4. Close out

- [ ] 4.1 Run every scenario's "Verified by" command, `pnpm --dir plugins/lifecycle test` and `pnpm check`, then commit and push.
