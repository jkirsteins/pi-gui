# lag-probe Specification

## Purpose

TBD - created by archiving change lag-probe. Update Purpose after archive.

## Requirements

### Requirement: The probe is off unless the environment turns it on

The lag probe SHALL be on for an app run only when `PI_GUI_LAG_PROBE` equals `1` when the app starts, also for the packaged app started with `open -a pi-gui --env PI_GUI_LAG_PROBE=1`. Otherwise it SHALL be off: no probe timer, observer or file, no `piApp.lagProbe` in the renderer, and every section call runs its work directly and returns its result.

#### Scenario: The app records nothing when the probe is off

- **WHEN** the app is started once without `PI_GUI_LAG_PROBE` and once with `PI_GUI_LAG_PROBE=0`, and each time the user creates a thread, selects it and quits
- **THEN** the user data folder has no `lag-probe` folder after either run
- **AND** `window.piApp.lagProbe` is undefined in the renderer
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "the app records nothing when the probe is off"`

#### Scenario: A disabled probe starts no timers and runs sections directly

- **WHEN** the probe core is created disabled with a fake clock, fake timers and a fake file sink, and a section is called with a function returning 42
- **THEN** the section returns 42
- **AND** no timer was scheduled, no observer was created and the sink received nothing
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "a disabled probe starts no timers and runs sections directly"`

#### Scenario: The packaged app started with open --env records

- **WHEN** the packaged macOS app is started with `open -n -a <pi-gui.app> --env PI_GUI_LAG_PROBE=1 --env PI_APP_USER_DATA_DIR=<temporary folder> --env PI_APP_TEST_MODE=background`
- **THEN** a recording whose first line is a `start` record appears in `<temporary folder>/lag-probe/`
- **AND** the test ends that app process using the process id from the `start` record
- **Verified by:** `pnpm --dir apps/desktop run test:prod:packaged-lag-probe`

### Requirement: A started probe writes a start record

When on, the probe SHALL write a `start` record at once with the format version, app version, Electron version, platform, CPU core count, main process id, timer and threshold settings, the measured cost of one section call, and a first machine-load sample, and SHALL expose `piApp.lagProbe.enabled === true` to the renderer.

#### Scenario: The probe turned on writes a start record

- **WHEN** the app is started with `PI_GUI_LAG_PROBE=1`
- **THEN** exactly one file named `<timestamp>-<pid>.jsonl` appears in `<user data>/lag-probe/`, where pid is the main process id
- **AND** its first line is a `start` record with format version 1, the app version, the Electron version, the platform, a positive core count, the main process id, a positive section cost and a load sample
- **AND** `window.piApp.lagProbe.enabled` is `true` in the renderer
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "the probe turned on writes a start record"`

### Requirement: Main-process blocks are detected

Main SHALL run a 50 ms repeating timer. A tick firing 50 ms or more late SHALL write a `block` record: time, delay, the sections run since the previous tick with self time clipped to that window (largest first, at most 30), untagged time (delay minus tagged self time, not below 0), the latest load sample's busy flag, and whether an app window was focused. A tick spanning a system suspend SHALL NOT make a block.

#### Scenario: An untagged block is recorded as untagged

- **WHEN** the probe is on and the test busy-waits 300 ms in main through the test runner, outside any section
- **THEN** the recording gets a main `block` record with a delay of at least 250 ms
- **AND** that record's tagged self time adds up to at most 50 ms and its untagged time is at least 200 ms
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "an untagged block is recorded as untagged"`

#### Scenario: Block attribution clips sections to the tick window

- **WHEN** the probe core runs with a fake clock, the last tick was at 1000 ms, a section `a` ran from 980 ms to 1020 ms, a section `b` ran from 1030 ms to 1230 ms, and the next tick fires at 1250 ms (due at 1050 ms)
- **THEN** a `block` record is written with a delay of 200 ms, sections `b` 200 ms then `a` 20 ms, and untagged 0 ms
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "block attribution clips sections to the tick window"`

#### Scenario: A system suspend does not count as a block

- **WHEN** the probe core runs with a fake clock, a suspend event arrives, the clock advances 10 seconds, a resume event arrives and the next tick fires
- **THEN** no `block` record is written for that tick
- **AND** `suspend` and `resume` records are written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "a system suspend does not count as a block"`

### Requirement: IPC handlers, driver calls and catalog calls are timed

Main SHALL time the synchronous part of every `ipcMain.handle` and `ipcMain.on` handler as section `ipc:<channel>`, and every method of the pi SDK driver and of the JSON catalog store's method groups called in main as `driver:<method>` and `catalog:<group>.<method>` (for example `catalog:sessions.upsertSession`). Sections nest, and a section's self time SHALL exclude its nested sections. Return values and thrown errors SHALL pass through unchanged.

#### Scenario: Section wrappers time handlers and methods under their names

- **WHEN** the probe core runs with a fake clock, a fake `ipcMain` gets a handler for channel `x:slow` whose call advances the clock 120 ms, a wrapped object's method `open` advances it 80 ms and calls a nested section `inner` that advances it 30 ms, a wrapped catalog-shaped object's method `sessions.upsertSession` advances it 10 ms, and each is called once
- **THEN** the next summary lists `ipc:x:slow` with 1 call and 120 ms, `driver:open` with 1 call and 50 ms self time, `inner` with 1 call and 30 ms, and `catalog:sessions.upsertSession` with 1 call and 10 ms
- **AND** the handler's and method's return values reach the callers unchanged, and a thrown error still propagates after its section is recorded
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "section wrappers time handlers and methods under their names"`

#### Scenario: IPC, driver, catalog and state work is timed

- **WHEN** the probe is on, the user creates a thread from the new-thread screen, then selects another seeded thread in the sidebar, and the next main summary is written
- **THEN** the summary's sections include `ipc:pi-gui:select-session`, `driver:createSession`, `catalog:sessions.upsertSession`, `state.emit`, `state.project`, `state.refresh` and `state.push` with at least one call each
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "IPC, driver, catalog and state work is timed"`

### Requirement: State, transcript and event relay work is timed

Main SHALL time as sections: `state.emit` (`DesktopAppStore.emit`), `state.project` (`projectStateForView`), `state.refresh` (synchronous steps of `refreshState`), `state.push` (every build and send of `pi-gui:state-changed` to a window), `transcript.build` (selected transcript record), `transcript.push` (patch and send of `pi-gui:selected-transcript-changed`) and `session-event:<type>` (synchronous steps of handling one driver event).

#### Scenario: A block inside a state push is attributed to it

- **WHEN** the probe is on, the test replaces each window's `webContents.send` so that the next `pi-gui:state-changed` send busy-waits 300 ms before sending, and the user collapses the sidebar
- **THEN** the recording gets a main `block` record whose sections include `state.push` with a self time of at least 300 ms
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "a block inside a state push is attributed to it"`

### Requirement: Persistence, git, orchestration and probe work is timed

Main SHALL time as sections: `ui-state.write` (serializing and writing UI state), `git.capture` (synchronous steps of turn checkpoint capture), `orchestration.project` (hydrating and projecting orchestration children), `workspace.sync` (synchronous steps of workspace sync) and `probe.flush` (the probe's own serialization and writes).

#### Scenario: Persistence, git, orchestration and probe work is timed

- **WHEN** the probe is on, the app opens a git project, the user sends a message there and the scripted model answers, and the next main summary is written
- **THEN** the summary's sections include `ui-state.write`, `git.capture`, `orchestration.project`, `workspace.sync` and `probe.flush` with at least one call each
- **AND** include at least one section whose name starts with `session-event:`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "persistence, git, orchestration and probe work is timed"`

### Requirement: Main writes periodic summaries

Every 30 seconds and when the app quits, main SHALL write a `summary` record with, per section, its calls, total self time and largest self time; Node's event-loop delay p50, p99 and max for the interval; the probe's own time; and the number of section calls.

#### Scenario: The main summary has event-loop delay and probe cost

- **WHEN** the probe is on, the user creates a thread and the next main summary is written
- **THEN** that summary has event-loop delay p50, p99 and max as numbers of at least 0 with p50 at most p99 at most max
- **AND** its probe time is a number of at least 0 and its section call count is above 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "the main summary has event-loop delay and probe cost"`

### Requirement: Renderer blocks are detected and timed

Each window's renderer probe SHALL run in the preload with the same 50 ms timer and `block` shape as main, process `renderer`, ignoring ticks while the document is hidden, the first tick after it becomes visible, and ticks over 10 seconds late. Every listener the preload registers with `ipcRenderer.on` SHALL run in section `ipc:<channel>`. It SHALL write renderer summaries like main's, with loop delay taken from its ticks.

#### Scenario: A block inside a pushed IPC listener is attributed to its channel

- **WHEN** the probe is on, the test registers through `window.piApp.onStateChanged` a listener that busy-waits 300 ms on its first call, and the user collapses the sidebar
- **THEN** the recording gets a renderer `block` record whose sections include `ipc:pi-gui:state-changed` with a self time of at least 300 ms
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "a block inside a pushed IPC listener is attributed to its channel"`

#### Scenario: A hidden window makes no blocks

- **WHEN** the renderer probe core runs with a fake clock and a fake document, the document becomes hidden, the clock advances 1 second between two ticks, the document becomes visible, the clock advances 1 second before the next tick, and then one more tick fires 300 ms late
- **THEN** only the last tick produces a `block` record, with a delay of 300 ms
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "a hidden window makes no blocks"`

### Requirement: React surfaces are timed

The renderer SHALL time sections `render:app`, `render:sidebar`, `render:timeline` and `render:composer`, each from the start of that component's render to its layout effect, with nested render sections subtracted from self time. When the probe is off these components SHALL do no timing work beyond checking that `piApp.lagProbe` is absent.

#### Scenario: Render and transcript sections are recorded

- **WHEN** the probe is on and the user selects a seeded thread with 40 messages, and the next renderer and main summaries are written
- **THEN** the renderer summary's sections include `render:app`, `render:sidebar`, `render:timeline`, `render:composer` and `ipc:pi-gui:selected-transcript-changed` with at least one call each
- **AND** the main summary's sections include `transcript.build` and `transcript.push` with at least one call each
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "render and transcript sections are recorded"`

### Requirement: Slow frames and slow interactions are recorded

The renderer SHALL write a `frame` record for every long animation frame of 50 ms or more (duration, script time, style and layout time, blocking time) and an `interaction` record for every key, click or pointer event of 100 ms or more (event name, the safe target of the event, duration, input delay, processing time).

#### Scenario: A slow key press is recorded with its target

- **WHEN** the probe is on, the test adds a keydown listener to the composer that busy-waits 300 ms, and the user types one letter into the composer
- **THEN** the recording gets an `interaction` record named `keydown` with target `composer`, a processing time of at least 300 ms and a duration of at least 250 ms
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "a slow key press is recorded with its target"`

#### Scenario: A slow frame is recorded with its script time

- **WHEN** the probe is on and the test schedules a timer in the renderer that busy-waits 200 ms
- **THEN** the recording gets a `frame` record with a duration of at least 200 ms and a script time of at least 190 ms
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "a slow frame is recorded with its script time"`

### Requirement: Machine load is recorded

Every 5 seconds main SHALL write a `load` record with the 1-minute load average, core count, whole-machine CPU use over the interval, CPU use of all pi-gui processes, CPU use of other programs (the difference, not below 0) and a busy flag. The machine SHALL count as busy when other programs used more than 50% of its CPU. Every `block` record SHALL carry the busy flag of the latest load sample.

#### Scenario: Load samples are recorded

- **WHEN** the probe is on and the app runs past its first load interval
- **THEN** the recording has a `load` record whose load average, core count, machine CPU, pi-gui CPU and other-programs CPU are numbers, with the CPU values between 0 and 100
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "load samples are recorded"`

#### Scenario: Blocks carry the busy flag of the latest load sample

- **WHEN** the probe core runs with fake CPU readings where other programs use 60% of the machine, a block happens, then the readings drop to 40% and another block happens
- **THEN** the first `load` record is busy and the second is not
- **AND** the first `block` record is marked busy and the second is not
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "blocks carry the busy flag of the latest load sample"`

### Requirement: One recording per app run in the user data folder

The probe SHALL write one JSONL file per app run to `<user data>/lag-probe/<timestamp>-<pid>.jsonl`, appending at most every 5 seconds and at quit, ending with an `end` record when the app quits normally. Renderer records SHALL reach it in batches sent at most every 5 seconds, validated by main and stored with the window id. At start the probe SHALL delete its oldest recordings so at most 20 remain, touching no other file.

#### Scenario: A closed app leaves a complete recording

- **WHEN** the app runs with the probe on, the user selects a thread, and the app quits
- **THEN** every line of the recording parses as JSON with a `type` field
- **AND** the first line is a `start` record and the last line is an `end` record
- **AND** it holds at least one record from the renderer with a window id
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "a closed app leaves a complete recording"`

#### Scenario: Old recordings are pruned and other files are kept

- **WHEN** the recording folder holds 25 recordings with distinct timestamps and a file `notes.txt`, and the probe starts in that folder
- **THEN** the folder holds the 19 newest old recordings, the new recording and `notes.txt`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "old recordings are pruned and other files are kept"`

### Requirement: The probe's work is bounded

The probe's budget SHALL be at most 1% of main-thread time in each process and at most 2 MB of recording per hour without blocks, plus at most 1 KB per block record. Per process it SHALL use one 50 ms tick timer, one 5 second flush timer and one 30 second summary timer, plus one 5 second load timer in main, and memory bounded by its section names and unflushed records.

#### Scenario: The probe's work is bounded in a simulated hour

- **WHEN** the probe core runs for a simulated hour with a fake clock and a fake sink, with 50 section names each called 100 times per second and no blocks
- **THEN** the timers fired at most 20 times per second for ticks, at most once per 5 seconds for flushes and load, and at most once per 30 seconds for summaries
- **AND** the sink received at most one write per 5 seconds and at most 2 MB in total
- **AND** a block record with 30 sections serializes to at most 1 KB
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "the probe's work is bounded in a simulated hour"`

### Requirement: The probe measures and reports its own cost

At start the probe SHALL time 10,000 empty sections for the cost of one section call, and every summary SHALL record the time spent in the probe's own callbacks and the number of section calls. The report SHALL state the estimated overhead per process against the 1% budget and flag it when over.

#### Scenario: The report states the overhead and flags it over budget

- **WHEN** the report is made from the fixture recording `apps/desktop/tests/fixtures/lag-probe/over-budget.jsonl`, whose summaries give the main probe 900 ms of own time and 2,000,000 section calls at 100 ns in 60 seconds
- **THEN** the report's overhead line reads `Probe overhead: main 1.8%, renderer 0.1% (budget 1%) - OVER BUDGET`
- **AND** for `apps/desktop/tests/fixtures/lag-probe/session.jsonl` it reads `Probe overhead: main 0.2%, renderer 0.1% (budget 1%)`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "the report states the overhead and flags it over budget"`

### Requirement: A report command reads recordings

`pnpm --dir apps/desktop run lag-report -- <inputs> [--out <file>]` SHALL accept recording files or workload output folders, or `--latest` with an optional `--dir` (default: the app's user data `lag-probe` folder), and SHALL write markdown to `--out` or standard output. It SHALL exit non-zero with a message naming the problem when an input is missing or has no `start` record.

#### Scenario: The report command writes a file, finds the latest recording and rejects bad input

- **WHEN** the command is run with the session fixture and `--out` to a temporary file, then with `--latest --dir` pointing at a folder with two recordings, then with a path that does not exist
- **THEN** the first run exits 0 and the file starts with `# pi-gui lag report`
- **AND** the second run's output names the newer recording
- **AND** the third run exits non-zero and its error output names the missing path
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "the report command writes a file, finds the latest recording and rejects bad input"`

### Requirement: The report ranks the sources of lag

For main and the renderer the report SHALL give blocks and total delay split into machine calm and busy, and the top 15 sources by total with blocks, total, p50, p95 and max of attributed delay (each block's delay split across its sections by self time, the rest `(untagged)`). It SHALL also give machine load, main's event-loop delay, busiest sections, slow frames and slow interactions by event and target.

#### Scenario: One recording is summarized

- **WHEN** the report is made from the fixture recording `apps/desktop/tests/fixtures/lag-probe/session.jsonl`
- **THEN** the output equals the checked-in expected file `apps/desktop/tests/fixtures/lag-probe/session.expected.md`, which lists main sources in the order `state.push`, `(untagged)`, `driver:createSession` with their counts, totals, p50, p95 and max, renderer sources led by `render:timeline`, and blocks split into calm and busy
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "one recording is summarized"`

### Requirement: The report compares runs and phases

Given several recordings, the report SHALL add one row per run and the median across runs of every number in the main and renderer tables. When a workload `workload.json` sits next to a recording, it SHALL add the blocked time in main and the renderer per workload phase.

#### Scenario: Several runs get per-run rows and medians

- **WHEN** the report is made from the three fixture workload folders under `apps/desktop/tests/fixtures/lag-probe/runs/`, each with a recording and a `workload.json`, whose main blocked totals are 400, 900 and 600 ms
- **THEN** the report has one row per run with 400, 900 and 600 ms, a median row with 600 ms, and a per-phase table for each phase named in `workload.json`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "several runs get per-run rows and medians"`

### Requirement: Interaction targets carry no project data

The renderer SHALL derive an `interaction` record's target from the target's `data-testid`. A test id that starts with `diff-panel-reviewed-` or `tree-row-` SHALL be recorded as that prefix without the trailing dash. A test id that starts with `workbench-tab-[` (an extension workbench tab) SHALL be recorded as `workbench-tab-extension`. Any other test id SHALL be recorded unchanged. Without a test id the target SHALL be the lowercased tag name, else `unknown`.

#### Scenario: A test id with a file path is recorded as its prefix

- **WHEN** the renderer probe gets slow click entries whose targets have the test ids `diff-panel-reviewed-src/app/main.ts`, `diff-panel-reviewed-README` and `tree-row-a1b2c3d4`
- **THEN** the `interaction` records have the targets `diff-panel-reviewed`, `diff-panel-reviewed` and `tree-row`
- **AND** no recorded target contains `src`, `app`, `main`, `README` or `a1b2c3d4`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "a test id with a file path is recorded as its prefix"`

#### Scenario: Other test ids are recorded unchanged

- **WHEN** the renderer probe gets slow click entries whose targets have the test ids `composer`, `sidebar-toggle`, `timeline-pane` and `workbench-tab-files`
- **THEN** the `interaction` records have exactly these test ids as targets
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "other test ids are recorded unchanged"`

#### Scenario: An extension workbench tab is recorded without its ids

- **WHEN** the renderer probe gets a slow click entry whose target has the test id `workbench-tab-` followed by `toolRefId({ kind: "extension", extensionId: "0123456789abcdef01234567", viewId: "private-project" })`
- **THEN** the `interaction` record has the target `workbench-tab-extension`
- **AND** the target contains neither `0123456789abcdef01234567` nor `private-project`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "an extension workbench tab is recorded without its ids"`

### Requirement: The recording has startup milestones measured from process start

When the probe is on, the `start` record SHALL carry `processStartAt`, the OS start time of the main process. The recording SHALL have one `milestone` record per name and app run, with `at` and `sinceProcessStart`. Main SHALL write `app-ready`, `store-ready`, `window-created` and `window-shown` (first `ready-to-show`). Renderers SHALL send `first-paint`, `first-state` and `first-transcript`, stored with the window id. A name already recorded SHALL be ignored.

#### Scenario: Milestones carry their offset from process start and are kept once per name

- **WHEN** the probe core runs with a fake clock and a fake sink, its start info has `processStartAt` 1000, it starts at clock 4000, `milestone("app-ready")` is called at clock 4500 and again at clock 4600, main stores a renderer batch from window 1 with a `milestone` record `first-paint` at 5000, then a batch from window 2 with `first-paint` at 5200, then a batch from window 1 with a `milestone` named `app-ready`, then a batch from window 1 with a `milestone` named `bogus`, and the probe shuts down
- **THEN** the start record has `processStartAt` 1000
- **AND** the sink received exactly two `milestone` records: `app-ready` at 4500 with `sinceProcessStart` 3500 and no window id, and `first-paint` at 5000 with `sinceProcessStart` 4000 and window id 1
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "milestones carry their offset from process start and are kept once per name"`

#### Scenario: Startup milestones are recorded from process start

- **WHEN** the app starts with the probe on and two seeded threads, and the user selects a seeded thread
- **THEN** the start record's `processStartAt` equals `process.getCreationTime()` read in the main process, and is earlier than the start record's `at`
- **AND** the recording has exactly one `milestone` record each for `app-ready`, `store-ready`, `window-created`, `window-shown`, `first-paint`, `first-state` and `first-transcript`
- **AND** each has a `sinceProcessStart` of at least 0 that differs from its `at` minus `processStartAt` by at most 0.01 ms
- **AND** `app-ready`, `store-ready`, `window-created` and `window-shown` are in this order by time
- **AND** `first-paint`, `first-state` and `first-transcript` carry as window id the `webContents.id` of the one app window, read in the main process
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "startup milestones are recorded from process start"`

### Requirement: Synchronous startup steps are timed

Main SHALL time the synchronous startup steps between app ready and the first window as sections `startup.services`, `startup.store`, `startup.owners`, `startup.ipc` and `startup.window`. Sections inside them SHALL keep their own time. In test mode only, `PI_APP_TEST_STARTUP_BLOCK_MS=<ms>` SHALL make main busy-wait that long inside `startup.store`.

#### Scenario: A block during startup is attributed to its startup section

- **WHEN** the app starts with the probe on, a summary interval of one hour and `PI_APP_TEST_STARTUP_BLOCK_MS=300`, the window shows the sidebar, and the app quits
- **THEN** the recording has a main `block` record whose sections include `startup.store` with a self time of at least 300 ms
- **AND** the one main summary written at quit lists `startup.services`, `startup.store`, `startup.owners`, `startup.ipc` and `startup.window` with at least one call each
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "a block during startup is attributed to its startup section"`

### Requirement: The report has a Startup section

When the start record has `processStartAt`, the single-recording report SHALL have a `## Startup` section after `## Recording`. It SHALL list each milestone's offset from process start, or `-` when missing, and the main and renderer blocks that started (`at` minus `delay`) before the window was shown. A recording without `processStartAt` SHALL get no Startup section.

#### Scenario: The report lists startup milestones and the blocks before the window was shown

- **WHEN** the report is made from the fixture recording `apps/desktop/tests/fixtures/lag-probe/startup.jsonl`, whose start record has `processStartAt` P, whose milestones are `app-ready` 3500, `store-ready` 4200, `window-created` 4300, `window-shown` 4800, `first-paint` 4900 and `first-state` 5000 ms after P, and whose blocks are a main block at P + 4400 with delay 300 (`startup.store` 250, untagged 50), a renderer block at P + 4850 with delay 220 (`render:app` 200, untagged 20), which starts before the window was shown and ends after it, and a main block at P + 6000 with delay 200 (`state.refresh` 150, untagged 50)
- **THEN** the report's Startup section equals the expected text in the test: rows App ready 3500, Store ready 4200, Window created 4300, Window shown 4800, First renderer paint 4900, First state in renderer 5000, First transcript in renderer `-`
- **AND** its blocks table has exactly the rows `main | 4100 | 300 | startup.store 250, (untagged) 50` and `renderer | 4630 | 220 | render:app 200, (untagged) 20`
- **AND** the report has `## Recording`, then `## Startup`, then `## Machine load`, in this order
- **AND** the report made from `apps/desktop/tests/fixtures/lag-probe/session.jsonl` has no `## Startup` heading
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "the report lists startup milestones and the blocks before the window was shown"`

### Requirement: Runtime messages are timed by kind

When the probe is on, main SHALL time each message it receives from a runtime process as a section `runtime.receive:<kind>`, where kind is the message's `kind` (`ready`, `response`, `call`, `cancel`, `event` or `pong`). Main SHALL also time the delivery of each runtime session event to its listeners as a section `runtime.receive:event:<type>`, where type is the event's `type`.

#### Scenario: Runtime messages are timed by kind

- **WHEN** the probe is on, the user starts a thread with the prompt "Say hello", the scripted answer appears, and the app quits
- **THEN** the main summaries have the sections `runtime.receive:ready`, `runtime.receive:response`, `runtime.receive:call` and `runtime.receive:event`, each with at least one call
- **AND** the main summaries have at least one section whose name starts with `runtime.receive:event:` and has at least one call
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "runtime messages are timed by kind"`

### Requirement: Garbage collection pauses in main are recorded

When the probe is on, main SHALL record each garbage collection pause as a span `gc:<kind>` (`minor`, `major`, `incremental`, `weakcb` or `other`). Each main summary after the first pause SHALL have a `gc` field: pause count, total and longest pause in its interval (ms), zeroes when it had none. A pause SHALL count in full, also inside a section. At quit, main SHALL take the pauses the observer holds; a pause Node has not passed to it yet is not counted.

#### Scenario: Garbage collection pauses in main are recorded

- **WHEN** the probe is on, the test makes main allocate and drop 2 000 000 small objects through the test runner, and the app quits
- **THEN** the `gc` counts of the main summaries add up to more than 0, and their totals add up to more than 0 ms
- **AND** the main summaries have at least one section whose name starts with `gc:`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "garbage collection pauses in main are recorded"`

### Requirement: The report shows garbage collection in main

The lag report SHALL show a garbage collection line in its main process section when a main summary has a `gc` field: the pause count, the total and the longest pause. One recording SHALL get sums over its main summaries. Several runs SHALL get the median of each run's values. A report whose recordings have no `gc` field SHALL have no such line.

#### Scenario: The report shows garbage collection in main

- **WHEN** a report is made from one recording whose main summaries have `gc` values `{ count: 3, total: 12, max: 6 }` and `{ count: 2, total: 8, max: 9 }`
- **AND** a report is made from three runs whose main summaries add up to counts 5, 7 and 9, totals 20, 30 and 40 ms and longest pauses 9, 4 and 6 ms
- **THEN** the first report contains the line `Garbage collection in main: 5 pauses, 20 ms in total, longest 9 ms`
- **AND** the second report contains the line `Garbage collection in main (median of runs): 7 pauses, 30 ms in total, longest 6 ms`
- **AND** the report of the existing fixture `session.jsonl` has no line that starts with `Garbage collection in main`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "the report shows garbage collection in main"`

### Requirement: A compare command reads a before and an after input

`pnpm --silent --dir apps/desktop run lag-compare -- <before> <after> [--out <file>]` SHALL accept two inputs. Each input is a workload output folder, a run folder or a recording file. The command SHALL write the markdown comparison to `--out`, or else to standard output with nothing else on standard output. With any other number of inputs it SHALL exit non-zero and print its usage to standard error.

#### Scenario: The compare command writes markdown and rejects a wrong number of inputs

- **WHEN** the command `pnpm --silent --dir apps/desktop run lag-compare --` is run with `apps/desktop/tests/fixtures/lag-probe/runs` and `apps/desktop/tests/fixtures/lag-compare/after`
- **THEN** it exits 0 and its standard output equals `apps/desktop/tests/fixtures/lag-compare/compare.expected.md`
- **AND** run again with `--out` to a temporary file, it exits 0 and the file equals the same expected file
- **AND** run with only the first input, and run with three inputs, it exits non-zero each time and its error output contains `Usage: lag-compare <before> <after> [--out <file>]`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-compare.spec.ts -g "the compare command writes markdown and rejects a wrong number of inputs"`

### Requirement: The comparison gives the change per tag, per process and in slow interactions

For main and the renderer, the comparison SHALL give each tag's count, total, p95 and max before and after, with the change, and mark a tag on one side only `new` or `gone`. It SHALL give untagged time on its own line per process, the blocked totals, and the slow interactions in total and per `<event> on <target>`. A side with several runs SHALL use the median of its runs.

#### Scenario: The comparison gives per-tag deltas for main and the renderer

- **WHEN** the comparison is rendered with before = the three runs in `apps/desktop/tests/fixtures/lag-probe/runs` (named `runs`) and after = the one run in `apps/desktop/tests/fixtures/lag-compare/after` (named `after`)
- **THEN** the output equals `apps/desktop/tests/fixtures/lag-compare/compare.expected.md`
- **AND** the output contains the lines `| Main blocked ms | 600 | 250 | -350, -58.3% |`, `Untagged: 50 -> 20 ms (-30, -60.0%)`, `| state.push |  | 1 -> 1 (0) | 280 -> 140 (-140, -50.0%) | 280 -> 140 (-140, -50.0%) | 280 -> 140 (-140, -50.0%) |`, `| ipc:pi-gui:get-turn-changes | new | 0 -> 1 (+1) | 0 -> 90 (+90) | 0 -> 90 (+90) | 0 -> 90 (+90) |`, `| render:sidebar | new | 0 -> 20 (+20) | 0 -> 1240 (+1240) | 0 -> 60 (+60) | 0 -> 100 (+100) |`, `| render:timeline |  | 1 -> 1 (0) | 160 -> 80 (-80, -50.0%) | 160 -> 80 (-80, -50.0%) | 160 -> 80 (-80, -50.0%) |` and `| keydown on composer | new | 0 -> 2 (+2) | 0 -> 130 (+130) |`
- **AND** the row of `session-event:assistantDelta` has the status `gone`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-compare.spec.ts -g "the comparison gives per-tag deltas for main and the renderer"`

### Requirement: The comparison warns when a side was noisy

When any run of a side is noisy (its `workload.json` load sample is busy, or its recording has a busy `load` record), the comparison header SHALL say `Noisy: the machine was busy during the <sides> runs. This comparison is unreliable.`, where `<sides>` is `before`, `after` or `before and after`. When no run is noisy, no line SHALL start with `Noisy:`.

#### Scenario: A noisy side makes the comparison unreliable

- **WHEN** the comparison is rendered with before = `apps/desktop/tests/fixtures/lag-probe/runs` and after = `apps/desktop/tests/fixtures/lag-compare/noisy`, whose load sample is busy
- **THEN** the output contains `Noisy: the machine was busy during the after runs. This comparison is unreliable.`
- **AND** with before = `noisy` and after = `after` it contains `Noisy: the machine was busy during the before runs. This comparison is unreliable.`
- **AND** with both sides `noisy` it contains `Noisy: the machine was busy during the before and after runs. This comparison is unreliable.`
- **AND** with before = `runs` and after = `after` no line starts with `Noisy:`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-compare.spec.ts -g "a noisy side makes the comparison unreliable"`

### Requirement: Slow hovers are recorded

The renderer SHALL write an `interaction` record named `pointerover` for every `pointerover` event of 100 ms or more, with the same fields as a slow key press (the safe target, duration, input delay, processing time). It SHALL record no other hover event (`pointerenter`, `pointerleave`, `pointerout`, `mouseover`, `mouseout`, `mouseenter`, `mouseleave`), so one hover gives one record.

#### Scenario: A slow hover is recorded once

- **WHEN** the probe is on, the test adds an element with test id `lag-hover-target` whose `pointerover` listener busy-waits 300 ms, and the mouse moves from outside that element onto it
- **THEN** the recording gets exactly one `interaction` record named `pointerover` with target `lag-hover-target`, a processing time of at least 300 ms and a duration of at least 250 ms
- **AND** the recording has no `interaction` record named `pointerenter`, `pointerleave`, `pointerout`, `mouseover`, `mouseout`, `mouseenter` or `mouseleave`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "a slow hover is recorded once"`

### Requirement: The report counts slow key presses and slow hovers per run

The report SHALL have a section `## Typing and hover`, after the slow interactions section, in the single-run report and in the multi-run report. It SHALL have a table with the columns `Run`, `Slow key presses`, `Key median ms`, `Slow hovers` and `Hover median ms`, and one row per run in input order. A slow key press is an `interaction` record named `keydown`. A slow hover is an `interaction` record named `pointerover`. The median column SHALL show `-` when its count is 0.

#### Scenario: The report counts slow key presses and slow hovers per run

- **WHEN** the report is made from three runs: `run-a` with `keydown` durations 120, 200 and 400 ms, `pointerover` durations 150 and 300 ms, and one `keyup` and one `mouseover` record, `run-b` with one `keydown` of 110 ms and no `pointerover`, and `run-c` with one `pointerover` of 130 ms and no `keydown`
- **THEN** the report has a `## Typing and hover` section with the rows `| run-a | 3 | 200 | 2 | 225 |`, `| run-b | 1 | 110 | 0 | - |` and `| run-c | 0 | - | 1 | 130 |`
- **AND** the report made from `run-a` alone has the same section with the row for `run-a`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "the report counts slow key presses and slow hovers per run"`
