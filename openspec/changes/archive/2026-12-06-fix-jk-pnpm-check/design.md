# Design

## Context

Checked on `jk` at 63cee2a6, step by step:

- `pnpm format:check`: fails, 6 files (listed in proposal.md).
- `pnpm lint`, `pnpm check:architecture`, `pnpm typecheck`: pass.
- `pnpm test:baseline`: stops at `test:guards`, where only "desktop tests use one public Electron helper entrypoint" fails, on `apps/desktop/tests/core/new-thread-project-picker.spec.ts`. The suites after it (catalogs, pi-sdk-driver, extension-ui, extension examples, release helpers, desktop unit) all pass when run on their own.

`apps/desktop/tests/helpers/electron-app.ts` already has `export * from "./native-input"`, so `getOpenDialogInvocationCount`, `stubNextOpenDialog` and `stubNextOpenDialogResult` are available from it.

## Goals / Non-Goals

**Goals:**

- `pnpm check` exits 0 on this branch, and so on `jk` once it is merged.

**Non-Goals:**

- CI that stops this from happening again (TASK-35, TASK-38).
- Any change to the guard test, the Prettier config or what `pnpm check` runs.
- Fixing desktop e2e tests that `pnpm check` does not run (for example TASK-68).

## Decisions

- Fix the files, not the guard. The guard reflects a deliberate rule (one public Electron helper entrypoint), and the fix is to move three names into the existing `../helpers/electron-app` import.
- Format with the repository's own Prettier (`pnpm exec prettier --write <files>`), so the result matches what `pnpm format:check` expects.
- If `jk` gains new failures before this merges, fix them in this change too, as long as they are format or guard fixes of the same kind. Anything else goes back to the lead.

## Risks / Trade-offs

- [`jk` moves while this is open and adds more unformatted files] -> merge `jk` into the branch before the PR gate, then rerun `pnpm check`.
- [A fresh worktree can lack `node_modules/electron/path.txt`, so the Electron loader test inside `test:guards` fails for reasons unrelated to the code] -> that is local setup, not part of this change. Run `pnpm install` or restore the file before running `pnpm check`. TASK-95 covers telling agents to install dependencies first.
