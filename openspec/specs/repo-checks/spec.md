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

### Requirement: Lint runs to completion and passes

`pnpm lint` SHALL finish without running out of memory and SHALL report no errors and no warnings, with every typed-lint program it has today.

#### Scenario: Lint passes

- **WHEN** `pnpm lint` runs at the root of the repository with dependencies installed
- **THEN** ESLint finishes, reports no problems, and the command exits 0
- **Verified by:** `pnpm lint`
