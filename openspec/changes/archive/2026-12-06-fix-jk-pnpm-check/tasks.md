# Tasks

## 1. Entrypoint guard

- [x] 1.1 In `apps/desktop/tests/core/new-thread-project-picker.spec.ts`, import `getOpenDialogInvocationCount`, `stubNextOpenDialog` and `stubNextOpenDialogResult` from `../helpers/electron-app` and remove the `../helpers/native-input` import. Verify: `node --test --test-name-pattern="desktop tests use one public Electron helper entrypoint" scripts/test-entrypoints.test.mjs` exits 0, and `pnpm --filter @pi-gui/desktop exec playwright test --list tests/core/new-thread-project-picker.spec.ts` still lists the spec's tests.

## 2. Formatting

- [x] 2.1 Run `pnpm exec prettier --write` on every file `pnpm format:check` flags. Verify: `pnpm format:check` exits 0 and `git diff` shows only whitespace and line-wrapping changes in those files.

## 3. Full check

- [x] 3.1 Merge the latest `jk` into the branch, then run `pnpm check`. Verify: it exits 0.
