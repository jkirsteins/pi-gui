# repo-checks Specification

## Purpose

The repository's own check suite, run with `pnpm check`, passes on the base branch so that every branch that merges it starts from a green check.

## Requirements

### Requirement: Source files are Prettier-formatted

Every file that `pnpm format:check` inspects SHALL already match Prettier's output.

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
