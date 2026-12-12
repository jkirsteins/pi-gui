## ADDED Requirements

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
