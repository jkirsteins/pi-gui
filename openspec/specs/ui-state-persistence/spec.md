# ui-state-persistence Specification

## Purpose

Defines how the app saves and restores its UI state and its orchestration children: one save scheduler for every caller, a separate store that writes only the children that changed, the move of children out of older `ui-state.json` files, and writes that do not read the saved file again.

## Requirements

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

### Requirement: Orchestration children are saved one file per child, and only when they change

The app SHALL keep each orchestration child in `<userData>/orchestration-children/<encoded child id>.json` as compact JSON `{"version":1,"child":...}`. A save SHALL write and serialize only the children whose saved form changed since the last save or load. A file that cannot be parsed, or is missing while its `.bak` exists, SHALL be read from a valid `.bak`. A file that parses but is not a valid child, or has no usable backup, SHALL make loading fail with an error naming it and stay unchanged.

#### Scenario: A save writes only the children that changed

- **WHEN** a child store in an empty folder saves 270 generated children of about 55 KB each, then saves deep copies of the same children, then saves copies in which one child's last evidence entry has a new status, then saves those copies again with an empty `command` added to one evidence entry of another child
- **THEN** the first save returns all 270 ids and writes 270 files, each one line of compact JSON with `version` 1
- **AND** the second save returns no ids and changes no file
- **AND** the third save returns only that child's id, and only that child's file has a new inode
- **AND** the second save serializes no child and the third save serializes only the changed child
- **AND** during the second and third saves the store reads no file in its folder, neither a child file nor a `.bak`
- **AND** the fourth save returns no ids and changes no file, because the saved form leaves an empty `command` out
- **AND** a new store that loads the folder returns the 270 children as last saved, newest first by `createdAt`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-child-store.spec.ts -g "a save writes only the children that changed"`

#### Scenario: A damaged child file is recovered from its backup or left unchanged

- **WHEN** one store folder holds a child file with invalid JSON and a valid `.bak`, a second folder holds a child file with invalid JSON and no `.bak`, a third folder holds only a valid `.bak` of a child file, and a fourth folder holds a child file that is valid JSON but not a valid child, and a valid `.bak`
- **THEN** loading the first folder returns the child from the `.bak`, and the next save of a change to that child keeps the damaged bytes in a `.corrupt.<id>` file next to it
- **AND** loading the second folder fails with an error that names the file, and the file's bytes are unchanged
- **AND** loading the third folder returns the child from the `.bak`
- **AND** loading the fourth folder fails with an error that names the file, and both of its files are unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-child-store.spec.ts -g "a damaged child file is recovered from its backup or left unchanged"`

### Requirement: Children in an older ui-state.json move into the child store

When `ui-state.json` holds `orchestrationChildren`, startup SHALL write each child whose id is not yet in the child store into the store, and only after that SHALL write `ui-state.json` without the field. It SHALL first keep the exact old bytes as `ui-state.pre-child-store.<id>.json`. When a child id is in both places, the child store SHALL win. `ui-state.json` SHALL keep version 19.

#### Scenario: Children in an older ui-state file move into the child store

- **WHEN** the user data holds a pretty-printed version 19 `ui-state.json` with a draft and three orchestration children A, B and C, where A has the goal "Legacy goal", and the child store already holds A with the goal "Stored goal"; the app starts once while the child store folder is read-only; then the folder is made writable, and the app starts, quits and starts again
- **THEN** the read-only start shows a startup diagnostic that the legacy UI state could not be fully migrated, `ui-state.json` still equals the seeded bytes, and no `ui-state.pre-child-store.*.json` file exists
- **AND** after the first writable start `ui-state.json` is version 19, has the draft and has no `orchestrationChildren` field, and the child store holds files for A, B and C
- **AND** exactly one `ui-state.pre-child-store.*.json` file exists and its bytes equal the seeded `ui-state.json`
- **AND** after the restart main's child records, read through the main-process test hook, hold exactly A with the goal "Stored goal" and B and C with their seeded goals, and the draft is restored
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "children in an older ui-state file move into the child store"`

### Requirement: UI state writes are compact and validate the saved file once

`ui-state.json` SHALL be written as compact JSON. The first write of `ui-state.json` or of a child file in a process SHALL read and validate the saved file as before. Later writes of that file in the same process SHALL NOT read or parse it again.

#### Scenario: ui-state is compact and later writes do not read the saved file

- **WHEN** `ui-state.json` already holds valid version 19 data, and `writePersistedUiState` writes a state with the draft "first", then "second", then "third" to it, while the test counts reads of the file and of its `.bak`
- **THEN** the first write reads the saved file
- **AND** the second and third writes read neither the file nor its `.bak`
- **AND** the file parses to version 19 with the draft "third", and its text is one line followed by a newline
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/persisted-data.spec.ts -g "ui-state is compact and later writes do not read the saved file"`
