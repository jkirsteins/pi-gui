## Context

`runWorkload` in `apps/desktop/scripts/lag-probe/workload.ts` uses `join(desktopDir, "test-results", "lag-workload", "<stamp>-<label>")` when `--out` is not given. Each run calls `runWorkloadSpec`, which starts `playwright test -c apps/desktop/playwright.config.ts`. Playwright clears that config's output folder first, which is `apps/desktop/test-results`.

## Assumptions tested

All spikes used Playwright 1.58.2 and Prettier 3.9.8 from the primary checkout.

1. Default output folder. `node_modules/playwright/lib/common/config.js` line 155 resolves `outputDir` as: CLI override, then project `outputDir`, then config `outputDir` (both relative to the config folder), then `join(packageJsonDir, "test-results")`. `packageJsonDir` is the folder of the nearest `package.json` above the config (`lib/util.js` `getPackageJsonPath`). So the default is not always `<config folder>/test-results`.
2. Deletion. `lib/runner/tasks.js` `createGlobalSetupTasks` adds `createRemoveOutputDirsTask` unless the internal `preserveOutputDir` override is set (only watch mode sets it, `lib/runner/testRunner.js` line 247). That task removes every project's `outputDir`. `lib/runner/testRunner.js` line 378 skips the global setup tasks when `--list` is given.
3. Reading the output folders without deleting anything. In a scratch copy (`/tmp/lagspike.*`, `node_modules` linked to the primary checkout, canary files in both `test-results` folders), `playwright test -c <config> --list --reporter=json` printed `config.projects[].outputDir` for all five configs, and both canaries were still there afterwards. Results:
   - `playwright.config.ts` -> `<repo>/test-results`
   - `apps/desktop/playwright.config.ts` -> `<repo>/apps/desktop/test-results`
   - `apps/desktop/tests/demo/playwright.demo.config.ts` -> `<repo>/apps/desktop/test-results`
   - `apps/desktop/scripts/product-media/playwright.config.ts` -> `<repo>/apps/desktop/test-results`
   - `.agents/skills/verify-pi-gui/scripts/playwright.config.ts` -> `<repo>/test-results`
     The reported paths are real paths (`/private/tmp/...` for `/tmp/...`).
4. Which suites delete folders. The desktop unit suite (`test:desktop-unit`) and all e2e lanes run `playwright test -c apps/desktop/playwright.config.ts`. `git grep` finds no `git clean`, no `rimraf` and no `rm -rf` of `test-results` or of `apps/desktop` folders in scripts. So Playwright's output folder clearing is the only way a test run deletes workload results.
5. Ignore file. Prettier 3.9.8 reads only the `.gitignore` in its working folder. In a spike, a file under a folder ignored by a nested `.gitignore` was still checked, and a file ignored by the root `.gitignore` was skipped. `pnpm format:check` runs `prettier --check .` at the repo root, and `report.md` and `workload.json` are not Prettier-formatted. So the entry goes into the root `.gitignore`.

## Decisions

### D1. Default folder `apps/desktop/lag-results/<timestamp>-<label>/`

Change only the `join(...)` in `runWorkload` to `join(desktopDir, "lag-results", "<stamp>-<label>")`. Keep `--out`, the timestamp format and the "not empty" refusal.

### D2. Ignore it in the root `.gitignore`

Add `/apps/desktop/lag-results/` to the root `.gitignore`, next to `test-results/`. This covers git and `pnpm format:check` (assumption 5). `apps/desktop/.gitignore` is not changed.

### D3. Test the default with the real smoke run

Change the existing test "two smoke runs write one report with medians" to drop `--out` and pass `--label lag-cli-<process.pid>-<Date.now()>`. Before the fix this test fails, because nothing is written to `apps/desktop/lag-results/`. Review fix round 1 adds a canary to this test (D6). The test finds the folder by listing `apps/desktop/lag-results/` for names ending in `-<label>`, asserts there is exactly one, and asserts the name matches `^\d{4}-\d{2}-\d{2}T[\d-]+Z-<label>$`. It removes only that folder in `t.after` (or a `finally`), with `rm(folder, { recursive: true, force: true })`. It never removes `apps/desktop/lag-results/` itself. The run time does not change: the test already ran two real smoke runs.

No fake-based test is added. A fake run that deletes `apps/desktop/test-results` would destroy a developer's Playwright traces during a unit test. The real run already proves the behaviour.

`--out` keeps working unchanged. The "a busy machine is refused" test still passes `--out`. The unit tests in `apps/desktop/tests/unit/lag-workload.spec.ts` pass `out` too.

### D4. Ask Playwright for the output folders

New test "the default results folder is outside every Playwright output folder" in `workload-cli.test.mjs`:

- Get the config list from `git ls-files -- '*playwright*.config.*'` run in the repo root. Assert the list is not empty.
- For each config, run `pnpm exec playwright test -c <config> --list --reporter=json` in the repo root. Parse stdout as JSON. Collect `config.projects[].outputDir`. Assert each config gives at least one.
- Compute the default folder as `realpathSync(desktopDir) + "/lag-results"` (the folder may not exist, so resolve the real path of `desktopDir` and join). Compare each output folder with `path.relative(outputDir, defaultFolder)`. Fail when the result is `""` or does not start with `..` and is not absolute.

This uses Playwright's own resolution, so a new config or an `outputDir` change is caught. `--list` does not clear anything (assumption 2 and 3). This one check covers acceptance criteria 2 and 3: the unit and e2e suites delete only Playwright output folders (assumption 4).

The default folder is written in the test as `lag-results` under `apps/desktop`. The smoke test in D3 checks that the command really writes there, so the two tests together pin the same path.

### D5. Ignore and docs checks

Two small tests in `workload-cli.test.mjs`, run in the repo root (`path.join(desktopDir, "../..")`):

- "git and prettier ignore the results folder": run `git check-ignore -q apps/desktop/lag-results/x/report.md` and assert exit 0. Run `pnpm exec prettier --file-info apps/desktop/lag-results/x/report.md`, parse stdout as JSON and assert `ignored === true`. The path does not need to exist. A spike with Prettier 3.9.8 showed `--file-info` reports `ignored: true` for a path under a folder in the root `.gitignore`, and `ignored: false` for a folder ignored only by a nested `.gitignore`. On the current tree both checks fail (`git check-ignore` exits 1, Prettier prints `ignored: false`).
- "the readme names the new default folder": read `apps/desktop/README.md` and assert it contains `apps/desktop/lag-results/<timestamp>-<label>/`. Run `git grep -n "test-results/lag-workload" -- ":!openspec" ":!backlog"` and assert exit code 1 (no match). `openspec/` and `backlog/` are excluded because they describe the bug and the history. On the current tree the only match is `apps/desktop/README.md` line 130.

### D6. The workload's Playwright runs keep their output in the run folder (review fix round 1)

`runWorkloadSpec` passes `--output <run-n folder>/playwright` to Playwright. Without it, every workload run clears `apps/desktop/test-results`, which deletes a developer's e2e traces and screenshots. With it, Playwright clears and fills only `run-<n>/playwright/`. `loadRuns` reads only `*.jsonl` and `workload.json` at the top of a run folder, so the report does not change.

A passing run leaves only `.last-run.json` in `run-<n>/playwright/`. Traces, screenshots and videos are kept only on failure. Playwright's last-run reporter writes that file into the output folder at the end of every run except `--list`. The smoke test reads it in both run folders and asserts status `passed`, so a wrong `--output` fails the test (review fix round 2).

The smoke test also proves it with a canary: it creates `apps/desktop/test-results/lag-cli-canary-<label>/trace.zip` before the command and asserts the file still exists afterwards. It creates the canary folder exclusively (it fails if the folder exists) and removes it only when it created it. It removes no other folder except the new results folder, which it finds by comparing `apps/desktop/lag-results/` with a listing taken before the command. This cleanup rule is a test-safety rule from the root `AGENTS.md` Safety section (never delete screenshots or temp artifacts without approval), not product behaviour, so it lives here and in tasks R1.2 and R2.1, not in the scenario. It snapshots `apps/desktop/lag-results/` before the command and deletes only folders that were not there.

Spike (Playwright 1.58.2, scratch copy): a run with the desktop config and no `--output` removed `apps/desktop/test-results/prior/trace.zip`. The same run with `--output r/run-1/playwright` kept it and created `r/run-1/playwright/.last-run.json` with `"status": "passed"` next to the existing files.

Risk: an unrelated e2e run started in the same checkout during the smoke test can remove the canary and fail the test. That costs a rerun, not data.

## Risks

- Listing all tests of `apps/desktop/playwright.config.ts` loads every spec file. If a spec fails to load, the list fails and the test fails with Playwright's error. That is the wanted signal.
