## ADDED Requirements

### Requirement: Renderer calls that change app state go through the action helper

A typed guard SHALL fail when code under `apps/desktop/src` uses a `PiDesktopApi` method that returns `Promise<DesktopAppState>` outside the `run` function of an object literal typed as `StateActionRequest`. It SHALL have no list of allowed call sites. It SHALL exempt only `getState`, `updateComposerDraft` in `use-composer-draft-sync.ts`, and files under `apps/desktop/src/app/actions/`. It SHALL stop with an error when an import does not resolve.

#### Scenario: A call outside the action helper fails the check

- **WHEN** the guard scans a sample renderer project that calls a state method directly, reads it as a value, destructures it, calls it through an element access, and calls it inside a `run` property of an untyped object
- **THEN** the guard reports each of these five uses with its file and line
- **AND** it reports no use inside the `run` of a `runStateAction` request, inside the `run` of a request built by a function that returns `StateActionRequest`, of `getState`, or of a method that does not return `Promise<DesktopAppState>`
- **AND** it reports no direct call in a file under `apps/desktop/src/app/actions/` and no direct `updateComposerDraft` call in `apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts`, but it reports a direct `updateComposerDraft` call in any other file
- **AND** the guard throws when the sample has an import that does not resolve
- **Verified by:** `node --test --test-name-pattern="a call outside the action helper fails the check" scripts/check-action-helper.test.mjs`

#### Scenario: The renderer passes the check

- **WHEN** the guard scans `apps/desktop/src` with the shared packages built
- **THEN** it finds the state methods `submitComposer`, `selectSession`, `forkThread`, `reorderPinnedSessions` and `respondToHostUiRequest`, and it reports no use
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern="the renderer calls main for app state only through the action helper" scripts/check-action-helper.test.mjs`

#### Scenario: pnpm check runs both renderer IPC guards

- **WHEN** the root `package.json` is read
- **THEN** the `test:guards` script runs `scripts/check-action-helper.test.mjs` and `scripts/renderer-sync-ipc.test.mjs`
- **AND** `test:baseline` runs `test:guards`, and `check` runs `test:baseline`
- **Verified by:** `node --test --test-name-pattern="pnpm check runs both renderer IPC guards" scripts/check-action-helper.test.mjs`

### Requirement: updateSnapshot is gone

The renderer SHALL have no `updateSnapshot` function, and no source or test file of the desktop app SHALL refer to it.

#### Scenario: No file refers to updateSnapshot

- **WHEN** the desktop app's source and test folders are searched for `updateSnapshot`
- **THEN** no match is found
- **Verified by:** `sh -c '! grep -rn updateSnapshot apps/desktop/src apps/desktop/tests'`
