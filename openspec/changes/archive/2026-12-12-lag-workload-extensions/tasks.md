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

## Review fix round 1

These are test fixes only. No scenario text and no `Verified by` command changes.

- [x] R1.1 Finding 1 (report check does not prove the section's place or contents). In `apps/desktop/tests/unit/lag-report.spec.ts`, test "the report lists each run's extensions", replace the three `expect` lines after `renderLagReport(...)` with:
  - `const runs = output.indexOf("\n## Runs\n");`, `const extensions = output.indexOf("\n## Extensions\n");`, `const medianRow = output.indexOf("\n| Median of 2 runs |");`.
  - `expect(runs).toBeGreaterThan(-1);` `expect(medianRow).toBeGreaterThan(runs);` `expect(extensions).toBeGreaterThan(medianRow);` The last row of the Runs table is the median row, so the heading comes after the whole table.
  - `const body = output.slice(extensions + "\n## Extensions\n".length);` `const section = body.slice(0, body.search(/\n#+ /)).trim();` `expect(section.split("\n")).toEqual(["- run-1: block-on-new-thread.ts, heavy", "- run-2: none"]);`
  - Why it fails before the fix in the reviewer's cases: with no Runs table, `runs` is -1; with Extensions before the table, `extensions < medianRow`; with the entries under another heading, `section` does not equal the two lines. Prove it once by hand: move the `"## Extensions"` block in `multiReport` (`apps/desktop/electron/diagnostics/lag-report.ts`) above `"## Runs"`, see the test fail, and restore it.
- [x] R1.2 Finding 2 (no-flag branch checks only run-1). In `apps/desktop/tests/unit/lag-workload.spec.ts`, test "extensions are copied into each run's agent folder and listed", replace the last two lines (`const plain = ...` and `expect(plain.extensions).toEqual([]);`) with a loop over `["run-1", "run-2"]` that reads `join(plainOut, run, "workload.json")` and asserts `expect(workload.extensions, run).toEqual([]);`. Before the fix, a `run-2` without `extensions` passes; after it, it fails.
- [x] R1.3 Finding 3 (marker pid can be missing or a string). In `apps/desktop/scripts/lag-probe/workload-cli.test.mjs`, test "a smoke run with the blocking extension keeps main free":
  - After `const mainPid = ...`, add `assert.ok(Number.isInteger(mainPid), \`main pid ${mainPid}\`);`.
  - In the marker loop, before `assert.notEqual(marker.pid, mainPid);`, add `assert.ok(Number.isInteger(marker.pid), \`marker pid ${marker.pid}\`);`.
  - A marker with no `pid` or with a string `pid` now fails. A numeric pid that equals main still fails `notEqual`. No product change: the extension already writes `process.pid`, a number.
- [x] R1.4 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts apps/desktop/tests/unit/lag-workload.spec.ts`, the change's three `Verified by` commands, and `pnpm format:check`. Commit this `tasks.md` section with the fixes.

Refuted:

- Finding 4 (an extension base name with a newline gives two Extensions lines): refuted. The names come only from `--extension` paths the user types for their own run (`workload-cli.ts` line 38). A newline in a file name is not a case the user or TASK-252's criteria ask for, and pi extension file names never contain one in practice. Escaping or rejecting such names is a guard nobody asked for, which the designer rules keep out of scope. The same input would also break other markdown in the report, which is not a contract the report makes.
