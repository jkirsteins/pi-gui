## MODIFIED Requirements

### Requirement: One command runs the workload and writes a report

`pnpm --dir apps/desktop run perf:lag-workload -- [--runs <n>] [--size full|smoke] [--force] [--out <folder>] [--label <text>]` SHALL build the app, run the workload, and write into `--out` (default `apps/desktop/lag-results/<timestamp>-<label>/`) a `run-<n>/` folder per run with its recording, `workload.json` and Playwright output in `playwright/`, and one `report.md` of all runs. It SHALL touch no other Playwright output. It SHALL exit 0 on success, 2 when it refused to start, and 1 otherwise.

#### Scenario: Two smoke runs write one report with medians

- **WHEN** `apps/desktop/test-results/lag-cli-canary-<unique label>/trace.zip` exists and the command is run with `--force --runs 2 --size smoke --label <unique label>` and without `--out`
- **THEN** it exits 0
- **AND** `apps/desktop/lag-results/` holds exactly one new folder whose name is a timestamp followed by `-<unique label>`
- **AND** that folder holds `run-1/` and `run-2/`, each with one recording that starts with a `start` record and ends with an `end` record, and a `workload.json`
- **AND** `report.md` starts with `# pi-gui lag report`, has a row for each run and a row named `Median of 2 runs`
- **AND** the canary file still exists
- **AND** the test deletes only the new results folder and the canary folder afterwards
- **Verified by:** `node --test --test-name-pattern "two smoke runs write one report with medians" apps/desktop/scripts/lag-probe/workload-cli.test.mjs`

## ADDED Requirements

### Requirement: Playwright runs do not delete workload results

The default results folder `apps/desktop/lag-results/` SHALL NOT be inside the output folder of any Playwright config in the repository, so that neither the workload's own Playwright runs nor the unit and e2e suites (which run through these configs) delete it.

#### Scenario: The default results folder is outside every Playwright output folder

- **WHEN** the test lists every Playwright config tracked by git (`git ls-files -- '*playwright*.config.*'`) and asks Playwright for each config's project output folders with `playwright test -c <config> --list --reporter=json`
- **THEN** every config reports at least one output folder
- **AND** `apps/desktop/lag-results` is neither equal to nor inside any reported output folder
- **Verified by:** `node --test --test-name-pattern "the default results folder is outside every Playwright output folder" apps/desktop/scripts/lag-probe/workload-cli.test.mjs`

### Requirement: The default results folder is ignored and documented

Git and the repository's Prettier format check SHALL ignore `apps/desktop/lag-results/`. `apps/desktop/README.md` SHALL name `apps/desktop/lag-results/<timestamp>-<label>/` as the default, and no file outside `openspec/` and `backlog/` SHALL name the old default `test-results/lag-workload`.

#### Scenario: Git and Prettier ignore the results folder

- **WHEN** the test asks `git check-ignore -q apps/desktop/lag-results/x/report.md` and `pnpm exec prettier --file-info apps/desktop/lag-results/x/report.md` in the repo root
- **THEN** `git check-ignore` exits 0
- **AND** Prettier prints JSON with `"ignored": true`
- **Verified by:** `node --test --test-name-pattern "git and prettier ignore the results folder" apps/desktop/scripts/lag-probe/workload-cli.test.mjs`

#### Scenario: The README names the new default folder

- **WHEN** the test reads `apps/desktop/README.md` and runs `git grep -n "test-results/lag-workload" -- ":!openspec" ":!backlog"` in the repo root
- **THEN** the README contains `apps/desktop/lag-results/<timestamp>-<label>/`
- **AND** `git grep` finds no match (exit code 1)
- **Verified by:** `node --test --test-name-pattern "the readme names the new default folder" apps/desktop/scripts/lag-probe/workload-cli.test.mjs`
