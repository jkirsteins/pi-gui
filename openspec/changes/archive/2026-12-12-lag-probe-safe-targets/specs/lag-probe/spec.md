## MODIFIED Requirements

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

## ADDED Requirements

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
