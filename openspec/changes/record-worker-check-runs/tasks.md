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
