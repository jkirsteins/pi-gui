# Spec Delta

## Purpose

Defines how the app saves and restores its UI state and its orchestration children: one save scheduler for every caller, a separate store that writes only the children that changed, the move of children out of older `ui-state.json` files, and writes that do not read the saved file again.

## ADDED Requirements

### Requirement: Saves are coalesced and survive a restart

Every request to save UI state SHALL go through one scheduler. A save SHALL run 250 ms after the last request and no later than 1,000 ms after the first request of a burst. Only quit, the three settings saves that roll back on failure, and the two child-notice saves SHALL save at once. Quit SHALL write every pending change. Drafts, settings and orchestration children saved while the app runs SHALL be restored after a restart.

#### Scenario: Typing 50 characters saves UI state at most twice

- **WHEN** the app runs with the lag probe on and a 250 ms summary interval, a thread is open, no `ui-state.write` call happened for 1 s, and the user types 50 characters into the composer 100 ms apart
- **THEN** `ui-state.json` contains the typed text
- **AND** the main summaries that cover the time from the first key press to 2 s after the text reached `ui-state.json` count at least 1 and at most 2 `ui-state.write` calls
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "typing 50 characters saves ui state at most twice"`

#### Scenario: Drafts, settings and child changes survive a quit right after the change

- **WHEN** the user data holds a parent thread, a child thread and a child-store file that links the child to the parent, and the user renames the child thread from the sidebar, types "draft survives restart" into the parent's composer, collapses the sidebar, and the app quits at once without waiting
- **THEN** after a restart the parent's composer shows "draft survives restart", the sidebar is collapsed, and `orchestrationChildren` in the app state has the child with its new title
- **AND** `ui-state.json` has no `orchestrationChildren` field
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "drafts, settings and child changes survive a quit right after the change"`

### Requirement: Orchestration children are saved one file per child, and only when they change

The app SHALL keep orchestration children in `<userData>/orchestration-children/`, one file `<encoded child id>.json` per child, holding compact JSON `{"version":1,"child":...}`. A save SHALL write only the files of children whose saved form changed since the last save or load. It SHALL NOT serialize the other children. A damaged child file SHALL be read from its `.bak` when the backup is valid, and SHALL never be overwritten when no usable backup exists.

#### Scenario: A save writes only the children that changed

- **WHEN** a child store in an empty folder saves 270 generated children of about 55 KB each, then saves deep copies of the same children, then saves copies in which one child's last evidence entry has a new status
- **THEN** the first save returns all 270 ids and writes 270 files, each one line of compact JSON with `version` 1
- **AND** the second save returns no ids and changes no file
- **AND** the third save returns only that child's id, and only that child's file has a new inode
- **AND** a new store that loads the folder returns the 270 children as last saved, newest first by `createdAt`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-child-store.spec.ts -g "a save writes only the children that changed"`

#### Scenario: A damaged child file is recovered from its backup or left unchanged

- **WHEN** one store folder holds a child file with invalid JSON and a valid `.bak`, and another store folder holds a child file with invalid JSON and no `.bak`
- **THEN** loading the first folder returns the child from the `.bak`, and the next save of a change to that child keeps the damaged bytes in a `.corrupt.<id>` file next to it
- **AND** loading the second folder fails with an error that names the file, and the file's bytes are unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-child-store.spec.ts -g "a damaged child file is recovered from its backup or left unchanged"`

### Requirement: Children in an older ui-state.json move into the child store

When `ui-state.json` holds `orchestrationChildren`, startup SHALL write each child whose id is not yet in the child store into the store, and only after that SHALL write `ui-state.json` without the field. It SHALL first keep the exact old bytes as `ui-state.pre-child-store.<id>.json`. When a child id is in both places, the child store SHALL win. `ui-state.json` SHALL keep version 19.

#### Scenario: Children in an older ui-state file move into the child store

- **WHEN** the user data holds a pretty-printed version 19 `ui-state.json` with a draft and three orchestration children A, B and C, where A has the goal "Legacy goal", and the child store already holds A with the goal "Stored goal", and the app starts, quits and starts again
- **THEN** after the first run `ui-state.json` is version 19, has the draft and has no `orchestrationChildren` field, and the child store holds files for A, B and C
- **AND** exactly one `ui-state.pre-child-store.*.json` file exists and its bytes equal the seeded `ui-state.json`
- **AND** after the second start the app state holds A with the goal "Stored goal", and B and C with their seeded goals, and the draft is restored
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "children in an older ui-state file move into the child store"`

### Requirement: UI state writes are compact and validate the saved file once

`ui-state.json` SHALL be written as compact JSON. The first write of `ui-state.json` or of a child file in a process SHALL read and validate the saved file as before. Later writes of that file in the same process SHALL NOT read or parse it again.

#### Scenario: ui-state is compact and later writes do not read the saved file

- **WHEN** `writePersistedUiState` writes a state with the draft "first" to a new path, the test then replaces that file and its `.bak` with invalid JSON, and `writePersistedUiState` writes a state with the draft "second" to the same path
- **THEN** the second write succeeds
- **AND** the file parses to version 19 with the draft "second", and its text is one line followed by a newline
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/persisted-data.spec.ts -g "ui-state is compact and later writes do not read the saved file"`
