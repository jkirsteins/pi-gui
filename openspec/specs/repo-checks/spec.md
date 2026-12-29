# repo-checks Specification

## Purpose

The repository's own check suite, run with `pnpm check`, passes on the base branch so that every branch that merges it starts from a green check.

## Requirements

### Requirement: Source files are Prettier-formatted

Every file that `pnpm format:check` inspects SHALL already match Prettier's output. Markdown under `openspec/` SHALL be left out of the check, because Prettier changes its meaning: it strips spaces inside code spans and joins words around escaped backticks.

#### Scenario: Formatting check passes

- **WHEN** `pnpm format:check` runs at the root of the repository
- **THEN** Prettier reports no files with style issues and the command exits 0
- **Verified by:** `pnpm format:check`

### Requirement: Desktop tests load Electron helpers through one entrypoint

Desktop test files SHALL import Electron test helpers only through `apps/desktop/tests/helpers/electron-app.ts`, never directly from `helpers/native-input` or `helpers/packaged-app`.

#### Scenario: Entrypoint guard passes

- **WHEN** the guard test "desktop tests use one public Electron helper entrypoint" scans `apps/desktop/tests`
- **THEN** it finds no file other than `helpers/electron-app.ts` that references `helpers/native-input` or `helpers/packaged-app`, and the test passes
- **Verified by:** `node --test --test-name-pattern="desktop tests use one public Electron helper entrypoint" scripts/test-entrypoints.test.mjs`

### Requirement: The full repository check passes

`pnpm check` (format check, lint, architecture check, typecheck and baseline tests) SHALL exit 0.

#### Scenario: pnpm check passes

- **WHEN** `pnpm check` runs at the root of the repository with dependencies installed
- **THEN** every step passes and the command exits 0
- **Verified by:** `pnpm check`

### Requirement: Generated release output is ignored only where it is created

The repository SHALL ignore the generated release launch folders under `apps/desktop/` whose names start with `release-`. The repository SHALL NOT ignore other folders whose names start with `release-`, such as an OpenSpec change folder.

#### Scenario: An OpenSpec change named release-* is tracked and desktop release output is ignored

- **GIVEN** the repository's `.gitignore`
- **WHEN** git checks `openspec/changes/release-runtime-view-declarations/proposal.md`, `apps/desktop/release-candidate/x` and `apps/desktop/release-notification-onboarding/x`
- **THEN** the change file is not ignored, and both desktop release paths are ignored
- **Verified by:** `! git check-ignore -q --no-index openspec/changes/release-runtime-view-declarations/proposal.md && git check-ignore -q --no-index apps/desktop/release-candidate/x && git check-ignore -q --no-index apps/desktop/release-notification-onboarding/x`

### Requirement: The repository tracks no task files or accidental files

This repository SHALL track no lifecycle task files, and none of these files added by accident: the gitignored `plans/` folder, `f1`, `video/public/captures/debug-fresh-app.png`, `video/public/captures/debug-pre-slash.png`, and the screenshots in `docs/pr-63/`.

#### Scenario: None of these files is tracked

- **WHEN** the tracked files under these paths and the lifecycle's old and new task folders are listed
- **THEN** the list is empty
- **Verified by:** `files=$(git ls-files -- .pi/task .pi-gui f1 plans docs/pr-63 video/public/captures/debug-fresh-app.png video/public/captures/debug-pre-slash.png) && test -z "$files"`

### Requirement: Lint finishes and finds no errors

`pnpm lint` SHALL run ESLint with a heap of 8192 MB, so that it does not run out of memory on a machine with at least 16 GB of memory. It SHALL report no errors and no warnings.

#### Scenario: pnpm lint passes

- **WHEN** `pnpm lint` runs at the root of the repository with dependencies installed
- **THEN** ESLint finishes without running out of memory, reports no problems, and the command exits 0
- **Verified by:** `pnpm lint`

### Requirement: The renderer changes app state only through the action helper

Renderer code SHALL call every desktop API method that returns `Promise<DesktopAppState>` only inside the `run` function of a state action request, outside `apps/desktop/src/app/actions/`. This includes `clearAnsweredComposerDraft`.

#### Scenario: The action helper guard passes

- **WHEN** the guard test "the renderer calls main for app state only through the action helper" scans `apps/desktop/src`
- **THEN** it finds no call that bypasses the action helper, and the test passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/check-action-helper.test.mjs "the renderer calls main for app state only through the action helper"`

### Requirement: The desktop declares no type of the generated remote protocol

No desktop source file SHALL declare a type with the name of a type exported by `crates/pi-remote-protocol/generated/pi-remote-protocol.ts`. The guard's fixture for a copied shape SHALL match a shape that the generated file has today.

#### Scenario: The remote protocol type guards pass

- **WHEN** the guard tests in `scripts/remote-protocol-types.test.mjs` run
- **THEN** "the desktop uses only the generated protocol types", "no desktop file hand-copies a generated protocol shape" and "a copy with quoted keys counts as a copy" all pass
- **Verified by:** `node --test scripts/remote-protocol-types.test.mjs`

### Requirement: Atomic writes stay in their owner modules

Only the registered owner modules SHALL use `writeFileAtomicQueued`. The worktree tracking store, `apps/desktop/electron/platform/worktrees/worktree-tracking.ts`, SHALL be one of them, because it owns `tracked-worktrees.json`.

#### Scenario: The state owner guard passes

- **WHEN** the guard test "reviewed marks, checkpoint storage and atomic writes stay in their owner modules" scans the desktop and package sources
- **THEN** it finds no use of `writeFileAtomicQueued` outside a registered owner, and the test passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/state-owner-boundary.test.mjs "reviewed marks, checkpoint storage and atomic writes stay in their owner modules"`
