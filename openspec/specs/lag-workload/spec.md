# lag-workload Specification

## Purpose

TBD - created by archiving change lag-probe. Update Purpose after archive.

## Requirements

### Requirement: One command runs the workload and writes a report

`pnpm --dir apps/desktop run perf:lag-workload -- [--runs <n>] [--size full|smoke] [--force] [--out <folder>] [--label <text>]` SHALL build the app, run the workload, and write into `--out` (default `apps/desktop/lag-results/<timestamp>-<label>/`) a `run-<n>/` folder per run with its recording, `workload.json` and Playwright output in `playwright/`, and one `report.md` of all runs. It SHALL touch no other Playwright output. It SHALL exit 0 on success, 2 when it refused to start, and 1 otherwise.

#### Scenario: Two smoke runs write one report with medians

- **WHEN** `apps/desktop/test-results/lag-cli-canary-<unique label>/trace.zip` exists and the command is run with `--force --runs 2 --size smoke --label <unique label>` and without `--out`
- **THEN** it exits 0
- **AND** `apps/desktop/lag-results/` holds exactly one new folder whose name is a timestamp followed by `-<unique label>`
- **AND** that folder holds `run-1/` and `run-2/`, each with one recording that starts with a `start` record and ends with an `end` record, a `workload.json`, and a `playwright/.last-run.json` with status `passed`
- **AND** `report.md` starts with `# pi-gui lag report`, has a row for each run and a row named `Median of 2 runs`
- **AND** the canary file still exists
- **Verified by:** `node --test --test-name-pattern "two smoke runs write one report with medians" apps/desktop/scripts/lag-probe/workload-cli.test.mjs`

### Requirement: Runs are repeated in fresh app data

The workload SHALL run `--runs` times (default 3), each in a fresh user data folder with `PI_GUI_LAG_PROBE=1`, and the report SHALL give the median across runs.

#### Scenario: The default is three runs with medians

- **WHEN** the workload runner is called without a run count, with a fake load sampler reporting a calm machine and a fake single-run function that returns fixture runs with main blocked totals of 400, 900 and 600 ms
- **THEN** the single-run function was called 3 times, each with a different user data folder and `PI_GUI_LAG_PROBE=1`
- **AND** the report has a median main blocked total of 600 ms
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-workload.spec.ts -g "the default is three runs with medians"`

### Requirement: A busy machine is refused unless forced

Before the first run the command SHALL sample machine load for 3 seconds (1-minute load average, core count, whole-machine CPU use) and SHALL treat the machine as busy when other programs used more than 50% of its CPU, the probe's rule. On a busy machine without `--force` it SHALL print the load, the CPU use and a hint to use `--force`, launch and write nothing, and exit 2.

#### Scenario: A busy machine is refused

- **WHEN** the command is run without `--force` and with the load-sample override `PI_GUI_LAG_WORKLOAD_LOAD_SAMPLE='{"load1":45,"cores":10,"machineCpuPct":90}'`
- **THEN** it exits 2
- **AND** its error output contains `machine is busy`, `90%` and `--force`
- **AND** the output folder was not created and no app process was launched
- **Verified by:** `node --test --test-name-pattern "a busy machine is refused" apps/desktop/scripts/lag-probe/workload-cli.test.mjs`

### Requirement: Noisy runs are marked

Before each run the command SHALL store a fresh 3 second load sample in that run's `workload.json`. A run SHALL be noisy when that sample or any `load` record in its recording is busy. The report SHALL mark noisy runs in their rows and say `Noisy: the machine was busy` in its header when any run is noisy.

#### Scenario: A forced run on a busy machine is marked noisy

- **WHEN** the workload runner is called with `force` and a fake load sampler reporting other programs at 90% CPU, and a fake single-run function returning a calm fixture run
- **THEN** the report header contains `Noisy: the machine was busy`
- **AND** every run row is marked noisy
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-workload.spec.ts -g "a forced run on a busy machine is marked noisy"`

#### Scenario: A run that gets busy midway is marked noisy

- **WHEN** the workload runner is called with a fake load sampler reporting a calm machine and a fake single-run function whose second run's recording has one busy `load` record
- **THEN** only the second run's row is marked noisy and the report header contains `Noisy: the machine was busy`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-workload.spec.ts -g "a run that gets busy midway is marked noisy"`

### Requirement: The workload drives normal use with a scripted model

A run SHALL use a local scripted model and no credentials, and SHALL run in order the phases `startup`, `open-long-threads`, `parallel-streaming` (threads stream at once, one writes files with a tool), `switch-while-streaming`, `lifecycle-task` (a thread in a lifecycle task edits a file and calls a lifecycle tool) and `typing`, writing each phase's start and end to `workload.json`. A phase that does not complete SHALL fail the run.

#### Scenario: A smoke run completes every phase with data from both processes

- **WHEN** one workload run of size smoke is executed (3 seeded threads of 40 messages, 2 streaming threads of 100 chunks, 4 switches, 1 lifecycle turn, 20 typed characters)
- **THEN** its `workload.json` lists the six phases in order, each with an end after its start, and records the size, the build's git commit, the model request count and the streamed chunk count
- **AND** the scripted model received requests from at least 3 distinct sessions, at least one of them listing a lifecycle tool, and streamed at least 200 chunks
- **AND** the recording has main and renderer `summary` records, and main summaries list `session-event:assistantDelta`, `state.push`, `transcript.push` and `git.capture` sections
- **Verified by:** `PI_GUI_LAG_WORKLOAD_SIZE=smoke PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/perf/lag-workload.spec.ts`

### Requirement: The workload depends only on the window, files and the scripted model

The workload SHALL drive the app only through its window (Playwright input and the renderer's `window.piApp` API), files on disk and the scripted model, and SHALL NOT use main-process test hooks, so it runs unchanged after the pi runtime moves out of main. Its one main-process call SHALL start Electron's `prevent-app-suspension` power save blocker.

#### Scenario: The workload uses no main-process test hooks

- **WHEN** the workload spec `apps/desktop/tests/perf/lag-workload.spec.ts` is read
- **THEN** it contains none of `__PI_APP_TEST_HOOKS`, `emitTestSessionEvent`, `emitTestSessionEvents`, `seedTranscriptMessages`, `streamAssistantDeltas`, `runOrchestrationRuntimeTool` and `installIpcInvokeControl`
- **AND** its only `electronApp.evaluate` call starts the `prevent-app-suspension` power save blocker
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-workload.spec.ts -g "the workload uses no main-process test hooks"`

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

### Requirement: Streaming threads stream thinking and tool-call argument deltas

In the `parallel-streaming` phase, each streaming thread's text reply SHALL start with reasoning chunks: 600 per thread at size smoke and 1000 at size full. The tool call of the thread that writes files SHALL stream its arguments one character per chunk.

#### Scenario: A smoke run streams reasoning chunks and tool-call argument chunks

- **WHEN** one workload run of size smoke is executed
- **THEN** the scripted model streamed at least 1200 reasoning chunks and at least 100 tool-call argument chunks
- **AND** the session files pi saved hold one reply per streaming thread with a thinking part whose text is all 600 reasoning chunks of that reply in order
- **AND** the session files hold the file-writing tool call with the same arguments the scripted model streamed
- **Verified by:** `PI_GUI_LAG_WORKLOAD_SIZE=smoke PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/perf/lag-workload.spec.ts`
