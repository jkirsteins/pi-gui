# renderer-ipc Specification

## Purpose

TBD - created by archiving change remove-renderer-sync-clipboard-read. Update Purpose after archive.

## Requirements

### Requirement: The renderer and preload make no synchronous IPC calls

Code in the renderer (`apps/desktop/src`) and in the preload (`apps/desktop/electron/preload*.ts`) SHALL NOT call `sendSync`. A synchronous IPC call blocks the renderer until main answers, so the UI freezes while main is busy. An automated guard SHALL fail when such a call is added.

#### Scenario: Guard finds no sendSync in renderer or preload code

- **WHEN** the guard test "renderer and preload make no synchronous IPC calls" scans every source file under `apps/desktop/src` and every `apps/desktop/electron/preload*.ts` file
- **THEN** no file contains the word `sendSync`, and the test passes
- **AND** the test fails and names the file when any of those files contains `sendSync`
- **Verified by:** `node --test --test-name-pattern="renderer and preload make no synchronous IPC calls" scripts/renderer-sync-ipc.test.mjs`

### Requirement: Renderer calls that change app state go through the action helper

A typed guard SHALL fail when renderer code reads a state-changing `PiDesktopApi` method by any key a property access, element access or destructuring can take, outside the `run` of a literal typed as the helper's `StateActionRequest`. No site allowlist. Exempt: `getState`, the draft autosave, uses under `app/actions/`. It SHALL stop on an unresolved import or a non-literal dynamic import. `any`, bare type parameters and reflection are outside it.

#### Scenario: A call outside the action helper fails the check

- **WHEN** the guard scans a sample renderer project that calls a state method directly, reads it as a value, destructures it in a declaration, calls it through an element access with a literal key, calls it inside a `run` property of an untyped object, calls it through an element access with a constant key, destructures it in two assignments (shorthand and renamed), and calls it inside the `run` of an object typed by a local interface also named `StateActionRequest`
- **AND** the sample also calls it through a key that is either `getState` or the method, destructures it in assignments with a quoted key and with a computed constant key, destructures it in a parameter, and destructures it in a declaration with a quoted key
- **THEN** the guard reports each of these fourteen uses with its file and line
- **AND** it reports no use inside the `run` of a `runStateAction` request, inside a `run` property written as `"run"`, inside a parenthesized `run` arrow, inside the `run` of a request built by a function that returns `StateActionRequest`, of `getState`, or of a method that does not return `Promise<DesktopAppState>`
- **AND** it reports no direct call in a file under `apps/desktop/src/app/actions/` and no direct `updateComposerDraft` call in `apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts`, but it reports a direct `updateComposerDraft` call in any other file
- **AND** the guard throws when the sample has a static import that does not resolve, a dynamic `import()` that does not resolve, a static import under `apps/desktop/src/app/actions/` that does not resolve, or a dynamic `import()` whose argument is a constant instead of a string literal, even when that path resolves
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
