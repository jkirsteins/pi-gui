## 1. Ledger and shared run function

- [x] 1.1 Write `plugins/lifecycle/test/run-check.test.ts` with the six named tests from the spec. The prompts-and-suites test reads the real files of this repository (`readSuites` on the repository root). Use real git repositories and `nodeExec` for git and bash, and a lifecycle thread built like `test/lifecycle-tools.test.ts` (role `implementer`). For the timeout test, wrap the exec so the scenario's bash command returns `{ code: 124, killed: "timeout" }` and records the `timeoutMs` it got.
- [x] 1.2 In `src/ledger.ts`, make `passedOnSameCode` follow the newest run of the command on the same code (see design.md).
- [x] 1.3 In `src/gates.ts`, add `runRecordedCheck` and make `runChecks` use it. Keep every existing test in `test/gates.test.ts` passing.

## 2. Suites and the tool

- [x] 2.1 In `src/state.ts`, add `suitesFromLifecycle(raw)` and `readSuites(root)`.
- [x] 2.2 In `extensions/lifecycle.ts`, register `run_check` (parameter `command`, signal passed through) as design.md says.
- [x] 2.3 Add `"suites": ["pnpm check", "pnpm test:desktop-unit", "pnpm e2e"]` to `openspec/lifecycle.json`.

## 3. Prompts and checks

- [x] 3.1 Add one line to `prompts/implementer.md` and one to `prompts/babysitter.md`: run scenario checks and the suites named in `openspec/lifecycle.json` with the `run_check` tool, not bash. Keep `test/prompts.test.ts` passing.
- [x] 3.2 Run every scenario's check command and `node --test "plugins/lifecycle/test/**/*.test.ts"`.

## Review fix round 1

- [x] R1.1 Scenario 3 starts from a newer recorded failure (finding 1, rule 1: the scenario as approved could not happen, because `run_check` on commit B reuses the pass from commit A and never runs). The designer reworded scenario 3 in `specs/worker-check-runs/spec.md`. Its name and check command stay the same. Commit that spec edit together with the test fix below. No product code changes: `passedOnSameCode` in `src/ledger.ts` is already correct.
- [x] R1.2 Make the test also query the older pass's tree (finding 2, rule 3: a `passedOnSameCode` that prefers an exact-tree match over recency still passes the test). In `plugins/lifecycle/test/run-check.test.ts`, test "a failing run on the same code makes the next run and the gate run the check again":
  - Before the openspec commit, save commit A's id: `const commitA = git(p.root, "rev-parse", "HEAD").toString().trim();`.
  - Keep the injected `recordRun(p.root, { command, exitCode: 1, tree })` for commit B's tree. Reword its comment: "The scenario starts from a newer recorded failure on commit B; a run_check on B would reuse A's pass."
  - Keep the existing asserts for `run_check` on B (ran count 2) and the gate on B (ran count 3, one failure).
  - Then, still inside the `try` with the flag file present, run `git(p.root, "checkout", "-q", "--detach", commitA)`, call `await runCheck(command)`, and `assert.equal(p.ran("a"), 4)`.
  - Why it fails before the fix: with an exact-match-first `passedOnSameCode`, the `run_check` on commit A returns A's recorded pass without a run, so the count stays 3.
  - Prove it: temporarily make `passedOnSameCode` check `run.tree === tree` passes first, confirm the test fails, then revert that change.
