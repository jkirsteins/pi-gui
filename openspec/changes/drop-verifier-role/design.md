# Design

## Context

Evidence from the 2026-12-06 session logs (9 lifecycle tasks, 55 threads):

- Verifier threads: 12 threads, about 190 minutes of real work plus 151 minutes blocked while sending reports. Leads' verifier briefs asked for mutation tests, design and security review, diff-scope review, `pnpm check`, regression suites, screenshots and flake loops of 5 to 16 runs. `plugins/lifecycle/prompts/verifier.md` asks for none of that.
- Verifier findings drove extra build rounds: MCP sign-in had 4 rounds (12:14 to 14:54), composer shell commands gained 3 scenarios mid-build and needed a second design approval.
- Review still found blocking bugs in 5 of 9 pull requests, so the verifier did not replace review.
- The same checks ran in each task by the implementer, the verifier, `check_gate pr`, `set_stage pr`, the reviewer (33 e2e runs in total) and the babysitter.
- 3 tasks failed the PR gate with "specs changed after approval". In fix-stage-badge-contrast the only edit was prettier adding blank lines after headings.

## Goals / Non-Goals

**Goals:** one re-run of the checks in build (the PR gate), one human-like judgement of the tests (the review), no false re-approvals after formatting.

**Non-Goals:** child completion notices and stall detection (TASK-22, TASK-85), `send_message_to_thread` blocking its sender, PR Babysitter behaviour, CI.

## Decisions

### Remove the verifier role instead of narrowing it

The user chose removal. The PR gate already does the verifier's mechanical job: `buildToPr` in `plugins/lifecycle/src/gates.ts` runs each scenario's `verifiedBy` with `bash -lc` from the worktree root, one by one (de-duplicated by command), and names the failing scenario with the output tail. Confirmed by reading the code and by the 2026-12-06 log, where it reported `Scenario "The mark appears, survives collapsing, and clears on the real sidebar" fails: ...`. The one judgement the gate cannot make, "does this test really prove the scenario", moves to the reviewer's single pass. The design gate's independent checklist already asks this before build.

### A saved removed role restores as blocked

Spike (2026-12-06, node 26.4.0, against the current `src/assign.ts`): `toAssignment({ kind: "role", role: "wizard" })` returns `{ kind: "none" }`, and `nextAssignment` on that with a plain message returns `{ kind: "role", role: "lead" }`. So without a fix, an existing verifier thread that gets any message becomes a lead with access to `set_stage`. `toAssignment` will return `{ kind: "blocked", error }` when the saved `role` is a string that is not in `ROLES`. The error names the role and says it no longer exists. The existing blocked path already injects "Do no task work. Report this problem to your parent thread" and never promotes a blocked thread to lead.

### Normalise whitespace in the spec fingerprint

`specFingerprint` will hash each delta spec file's text with every run of whitespace (spaces, tabs, line breaks) collapsed to one space and the ends trimmed. Spike: the repository's prettier run on `openspec/changes/archive/2026-12-06-fix-stage-badge-contrast/specs/sidebar-stage-badge/spec.md` with blank lines removed only re-added blank lines, and the whitespace-collapsed texts before and after were identical. Words, punctuation and backticks are unchanged by the normalisation, so any wording edit still changes the hash.

Alternative considered: hash the parsed requirement and scenario fields. Rejected: the parser does not keep the WHEN and THEN text, so a weakened THEN would go unnoticed.

### Prompt behaviour is checked by reading the prompt files

The extension injects `plugins/lifecycle/prompts/<name>.md` as-is (`prompt(name)` in `extensions/lifecycle.ts`). The new `plugins/lifecycle/test/prompts.test.ts` reads those files and asserts the required instructions are present and the forbidden ones absent, using the Build, PR and Review sections of `lead.md` and the first-pass list of `reviewer.md`. The tests must fail on today's prompts: `lead.md` line 23 starts a verifier, and `reviewer.md` has no test judgement and no rule against re-running checks.

### Lead blocking criteria match the reviewer's

`lead.md`'s Review section lists when a finding is blocking. It gains "or its check does not prove it", so the lead does not downgrade the reviewer's new blocking finding to a note.

## Risks / Trade-offs

- [Fewer issues caught before the PR] -> The reviewer gets the test judgement, the 2-round fix cap stays, and on 2026-12-06 review caught blockers the verifier had missed.
- [In-flight approvals] -> A task approved under the old hash and still in build fails the PR gate once with "specs changed" and needs one re-approval. On 2026-12-06 no task is in build, so this is accepted without a compatibility path.
- [Prompt tests check text, not model behaviour] -> They pin what the model is told, which is the part this repository controls. Model compliance stays visible in the session logs.

## Related backlog

TASK-90 (one verifier per task) becomes obsolete for the verifier part once this merges. The lead updates it after merge.
