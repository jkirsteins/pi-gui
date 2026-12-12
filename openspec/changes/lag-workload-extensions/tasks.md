## 1. Copy extensions and list them in workload.json

- [x] 1.1 In `apps/desktop/tests/unit/lag-workload.spec.ts`, add the test "extensions are copied into each run's agent folder and listed" as the scenario says. Create `slow.ts` and `heavy/index.ts` in a temporary folder. The fake `runOnce` reads the files under `join(input.userDataDir, "agent", "extensions")` and then copies a fixture run, like `copyFixture`. Run it and see it fail.
- [x] 1.2 In `apps/desktop/scripts/lag-probe/workload.ts`, add `extensions?: readonly string[]` to `WorkloadOptions`. In `runWorkload`, before each `runOnce`, copy each path with `cp(path, join(userDataDir, "agent", "extensions", basename(path)), { recursive: true })` (design D1). When rewriting `workload.json`, add `extensions: (options.extensions ?? []).map((path) => basename(path))`. In `apps/desktop/electron/diagnostics/lag-report.ts`, add `readonly extensions?: readonly string[]` to `WorkloadInfo`. Run the test and see it pass.

## 2. Report section

- [x] 2.1 In `apps/desktop/tests/unit/lag-report.spec.ts`, add "the report lists each run's extensions" as the scenario says. Build the two runs from the existing fixture recordings with `workload` objects that hold `phases: []` and the two `extensions` lists. Run it and see it fail.
- [x] 2.2 In `lag-report.ts` `multiReport`, insert a `## Extensions` section right after `runRows(analyses)`, with one line per run as design D3 says. Run the test and see it pass. Run the whole `lag-report.spec.ts` and `lag-workload.spec.ts` to check that no earlier test broke.

## 3. CLI flag, test extension and end-to-end check

- [x] 3.1 In `apps/desktop/scripts/lag-probe/workload-cli.test.mjs`, add "a smoke run with the blocking extension keeps main free" as the scenario says. Use `--out` in a new temporary folder, so `lag-results/` gets nothing. Pass `PI_GUI_LAG_WORKLOAD_LOAD_SAMPLE: undefined`, `PI_GUI_BLOCK_EXTENSION_MS: "1000"` and `PI_CODING_AGENT_DIR: <canary>` in the command's environment. Read the recording as the only `*.jsonl` file in `run-1/`. Give the test a timeout of 20 minutes. Run it and see it fail.
- [x] 3.2 Write `apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts` as design D4 says.
- [x] 3.3 In `apps/desktop/scripts/lag-probe/workload-cli.ts`, parse a repeatable `--extension <path>`, resolve each path with `resolve(process.env.INIT_CWD ?? process.cwd(), path)` (design D2), pass the list as `extensions`, and add `[--extension <path>]...` to `USAGE`. Run the test and see it pass.
- [x] 3.4 In `apps/desktop/README.md`, after the sentence about `--size smoke`, add one sentence: `--extension <path>` (repeatable) copies a pi extension into each run's temporary agent folder, and `apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts` is a test extension that blocks each thread start for `PI_GUI_BLOCK_EXTENSION_MS` ms (default 1000).

## 4. Close

- [x] 4.1 Run every "Verified by" command of this change, `node --test --test-name-pattern "a busy machine is refused" apps/desktop/scripts/lag-probe/workload-cli.test.mjs`, the whole `apps/desktop/tests/unit/lag-workload.spec.ts` and `apps/desktop/tests/unit/lag-report.spec.ts`, `pnpm --dir apps/desktop exec tsc -p tsconfig.electron.json --noEmit`, and `pnpm format:check`.
