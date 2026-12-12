## ADDED Requirements

### Requirement: Runs can load chosen extensions

`perf:lag-workload` SHALL accept `--extension <path>`, more than once. A relative path SHALL be resolved against the folder the command was run from. Before each run, the runner SHALL copy each path (a file or a folder) into `<run user data folder>/agent/extensions/<base name>`, the temporary agent folder of that run. It SHALL NOT read or write the user's agent folder. Each run's `workload.json` SHALL hold `extensions`: the base names in flag order, or `[]` without the flag.

#### Scenario: Extensions are copied into each run's agent folder and listed

- **WHEN** the workload runner is called with `extensions` set to a file `slow.ts` and a folder `heavy/` that holds `index.ts`, a calm fake load sampler, and a fake single-run function that records the files under `<userDataDir>/agent/extensions/` and returns a fixture run
- **THEN** every call of the single-run function saw `slow.ts` and `heavy/index.ts` there, with the same contents as the sources
- **AND** every run's `workload.json` has `extensions` equal to `["slow.ts", "heavy"]`
- **AND** a second runner call without `extensions` writes `extensions` equal to `[]`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-workload.spec.ts -g "extensions are copied into each run's agent folder and listed"`

### Requirement: The report lists each run's extensions

A report with run rows SHALL have a section `## Extensions` after the `## Runs` table, with one line per run: `- <run name>: <base names joined by ", ">`, or `- <run name>: none` when the run loaded no extensions.

#### Scenario: The report lists each run's extensions

- **WHEN** a report is rendered from two fixture runs whose workloads list `["block-on-new-thread.ts", "heavy"]` and `[]`
- **THEN** it has the heading `## Extensions` after the `## Runs` table
- **AND** it has the lines `- run-1: block-on-new-thread.ts, heavy` and `- run-2: none`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "the report lists each run's extensions"`

### Requirement: A shipped test extension blocks each thread start outside main

The repository SHALL ship `apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts`. On each `session_start` it SHALL block its event loop for `PI_GUI_BLOCK_EXTENSION_MS` ms (default 1000), then append a marker line to `<PI_GUI_LAG_WORKLOAD_OUT>/block-on-new-thread.log`. A run that loads it SHALL have no main `block` record with a delay of at least `PI_GUI_BLOCK_EXTENSION_MS - LAG_PROBE_TICK_MS`.

#### Scenario: A smoke run with the blocking extension keeps main free

- **WHEN** the command is run with `--force --runs 1 --size smoke --out <temp folder> --extension apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts`, with `PI_GUI_BLOCK_EXTENSION_MS=1000`, and with `PI_CODING_AGENT_DIR` set to a canary folder that holds `settings.json` and `extensions/keep.ts`
- **THEN** it exits 0
- **AND** `report.md` has the line `- run-1: block-on-new-thread.ts`
- **AND** `run-1/block-on-new-thread.log` has at least 3 lines, each with `blockedMs` of at least 1000 and a `pid` that differs from the `pid` of the recording's `start` record
- **AND** the run's recording has no `block` record with `process` `main` and `delay` of at least 950
- **AND** the canary folder holds exactly `settings.json` and `extensions/keep.ts`, with their contents unchanged
- **Verified by:** `node --test --test-name-pattern "a smoke run with the blocking extension keeps main free" apps/desktop/scripts/lag-probe/workload-cli.test.mjs`
