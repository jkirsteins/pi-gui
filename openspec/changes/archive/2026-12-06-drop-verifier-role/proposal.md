# Proposal

## Why

The sessions of 2026-12-06 show that the verifier thread has turned into a second code review that runs before the real one. Leads add mutation tests, design reading, security and scope review, regression suites, screenshots and flake loops to its brief. That caused up to 4 extra fix rounds in build (about 2.5 hours on one task), mid-build spec growth and repeated design approvals. Review still found blocking bugs in 5 of 9 pull requests afterwards. The intended workflow is "implement -> every scenario's check passes -> PR -> one review". The build-to-PR gate already runs every scenario's "Verified by" command one by one, so a separate verifier thread is redundant.

## What Changes

- **BREAKING** Remove the verifier role: no `verifier` entry in the role list, the role table or the prompts. A brief headed `Role: verifier` is refused as an unknown role.
- A thread that saved the verifier role before this change is restored as blocked, not as having no role. Today an unknown saved role turns the thread into a lead on its next message.
- Lead instructions: when the implementer reports, go straight to `set_stage` with `stage: "pr"`. The gate runs every scenario's check. A failing gate goes back to the implementer. The lead does not call `check_gate` for `pr` first and does not re-run the checks itself.
- Reviewer instructions: the single review also judges, for each scenario, whether its test really proves the scenario. A test that cannot fail, or that tests something weaker, is a BLOCKING finding. The reviewer does not re-run the change's checks, because the PR gate ran them on this head. It runs a test only to reproduce a finding.
- The approved-spec fingerprint ignores whitespace and blank lines, so a formatter run on the spec no longer forces a second design approval. Any change to the wording still does.

Out of scope: worker completion notices and lead stall detection (TASK-22, TASK-85), `send_message_to_thread` blocking the sender, and the PR Babysitter's re-runs after merging the base branch. Those re-runs caught a real break on 2026-12-06, so they stay.

## Capabilities

### New Capabilities

- `role-instructions`: what each lifecycle role's instructions tell it to do at the build-to-review handover: who runs the scenario checks, and who judges whether each test proves its scenario.

### Modified Capabilities

- `role-models`: the role list and role table no longer include the verifier. Removed roles are refused in briefs and restored as blocked from saved sessions.
- `build-gate`: the approved-spec fingerprint ignores formatting-only edits.

## Impact

- `plugins/lifecycle/src/roles.ts`, `plugins/lifecycle/src/assign.ts`, `plugins/lifecycle/roles.json`
- `plugins/lifecycle/src/gates.ts` (`specFingerprint`)
- `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/reviewer.md`. `plugins/lifecycle/prompts/verifier.md` is deleted.
- Tests: `plugins/lifecycle/test/roles.test.ts`, `assign.test.ts`, `gates.test.ts`, and a new `plugins/lifecycle/test/prompts.test.ts`
- Existing verifier threads in the sidebar keep their history. They become blocked threads that do no task work.
