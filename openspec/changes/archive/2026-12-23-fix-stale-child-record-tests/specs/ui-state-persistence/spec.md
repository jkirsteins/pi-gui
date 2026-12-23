## MODIFIED Requirements

### Requirement: Saves are coalesced and survive a restart

One owner SHALL write UI state and orchestration children, only through `requestSave()`, which saves 250 ms after the last request and no later than 1,000 ms after the first request of a burst, through `flushNow()`, which saves at once, or in the startup migration. No other module SHALL be able to write `ui-state.json` or a child file. Quit SHALL write every pending change. Drafts, settings and children saved while the app runs SHALL be restored after a restart.

#### Scenario: Typing 50 characters saves UI state at most twice

- **WHEN** the app runs with the lag probe on and a 250 ms summary interval, a thread is open, no `ui-state.write` call happened for 1 s, and the user types 50 characters into the composer 100 ms apart
- **THEN** `ui-state.json` contains the typed text
- **AND** the main summaries that cover the time from the first key press to 2 s after the text reached `ui-state.json` count at least 1 and at most 2 `ui-state.write` calls
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "typing 50 characters saves ui state at most twice"`

#### Scenario: A burst saves at least once per second and spaced requests save 250 ms after each

- **WHEN** the save scheduler runs on a test clock and gets a save request every 100 ms from 0 ms to 2,900 ms, and later three requests at 10,000 ms, 10,400 ms and 10,800 ms
- **THEN** the burst saves exactly at 1,000 ms, 2,000 ms and 3,000 ms
- **AND** the three spaced requests save exactly at 10,250 ms, 10,650 ms and 11,050 ms
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/save-scheduler.spec.ts -g "a burst saves at least once per second and spaced requests save 250 ms after each"`

#### Scenario: Only the UI state owner can write UI state

- **WHEN** the desktop sources are type-checked, the host-boundary and state-owner guards run with their fixtures, and the exports and instance members of `persistence/ui-state-persistence.ts` are listed with the TypeScript checker
- **THEN** the type check and both guards pass on the real sources
- **AND** the owner module exports only `UiStatePersistence` and `UiStateSnapshot`, and the members of `UiStatePersistence` other than `#private` ones are exactly `ready`, `load`, `migrateLegacyChildren`, `markReady`, `block`, `requestSave`, `flushNow` and `holdScheduledSavesForTest`
- **AND** the host-boundary guard rejects a fixture module other than `persistence/ui-state-persistence.ts` that imports `persistence/ui-state-file.ts` or `persistence/orchestration-child-store.ts` by value, by type or dynamically, and accepts the same import in the owner
- **AND** the state-owner guard rejects `writeFileAtomicQueued` outside its owner modules
- **Verified by:** `pnpm --filter @pi-gui/desktop run typecheck && node scripts/check-host-boundary.mjs && node --test scripts/check-host-boundary.test.mjs scripts/state-owner-boundary.test.mjs && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ui-state-owner.spec.ts -g "the ui state owner exposes no raw writer"`

#### Scenario: A save waits for child writes still in flight

- **WHEN** a test holds a child store's file write for one child and starts more saves of that child while the write is held
- **THEN** a save of a newer value started during the hold leaves the newer value in the file after the release
- **AND** a save of an unchanged copy started during the hold does not resolve before the held write finishes, and then returns no ids
- **AND** when the held write fails, the saves that waited for it reject with its error, and the next save of that child writes it again
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-child-store.spec.ts -g "a save waits for child writes still in flight"`

#### Scenario: Drafts, settings and child changes survive a quit right after the change

- **WHEN** the user data holds a parent thread, a child thread and a child-store file that links the child to the parent, a test hook keeps every scheduled save from running, and the user renames the child thread from the sidebar, types "draft survives restart" into the parent's composer, collapses the sidebar, and the app quits
- **THEN** more than 1 s after the last change and before the quit, neither `ui-state.json` nor the child's file holds the changes
- **AND** after a restart the parent's composer shows "draft survives restart", the sidebar is collapsed, and main's child records, read through the main-process test hook, hold exactly the child, with the title "Renamed child"
- **AND** after the quit and before the restart, the child's file in the child store holds the title "Renamed child"
- **AND** `ui-state.json` has no `orchestrationChildren` field
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "drafts, settings and child changes survive a quit right after the change"`

### Requirement: Children in an older ui-state.json move into the child store

When `ui-state.json` holds `orchestrationChildren`, startup SHALL write each child whose id is not yet in the child store into the store, and only after that SHALL write `ui-state.json` without the field. It SHALL first keep the exact old bytes as `ui-state.pre-child-store.<id>.json`. When a child id is in both places, the child store SHALL win. `ui-state.json` SHALL keep version 19.

#### Scenario: Children in an older ui-state file move into the child store

- **WHEN** the user data holds a pretty-printed version 19 `ui-state.json` with a draft and three orchestration children A, B and C, where A has the goal "Legacy goal", and the child store already holds A with the goal "Stored goal"; the app starts once while the child store folder is read-only; then the folder is made writable, and the app starts, quits and starts again
- **THEN** the read-only start shows a startup diagnostic that the legacy UI state could not be fully migrated, `ui-state.json` still equals the seeded bytes, and no `ui-state.pre-child-store.*.json` file exists
- **AND** after the first writable start `ui-state.json` is version 19, has the draft and has no `orchestrationChildren` field, and the child store holds files for A, B and C
- **AND** exactly one `ui-state.pre-child-store.*.json` file exists and its bytes equal the seeded `ui-state.json`
- **AND** after the restart main's child records, read through the main-process test hook, hold exactly A with the goal "Stored goal" and B and C with their seeded goals, and the draft is restored
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "children in an older ui-state file move into the child store"`
