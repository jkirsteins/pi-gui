## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once if the worktree has no `node_modules`.
- [x] 0.2 Read `design.md` first. It names the functions, fields, files and test hooks. Use them as written.
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.4 Run driver and desktop unit tests with `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE` when the shell runs inside pi-gui. Otherwise the catalog refuses writes.

## 1. A finished thread stays finished (D1, D6)

- [x] 1.1 Add the test hooks of D6 (`DesktopAppStore` methods, the holds in `refreshStateNow` and `hydrateSelectedSessionAfterSelection`, and the six hooks in `main.ts`).
- [x] 1.2 Create `apps/desktop/tests/core/run-end.spec.ts` with the rig of D7. Write the test `a refresh that read the thread list during the run does not bring Working back` exactly as its scenario in `specs/run-end/spec.md` says. Poll `stateRefreshHeld` until it returns true before releasing the refresh. Run its `Verified by` command and see it fail at the check after `releaseStateRefreshes` (the composer shows "Stop run" again).
- [x] 1.2a In the same file, write the test `opening a thread whose run ends during the opening does not bring Working back` exactly as its scenario says, with the rig notes of D7. Run its `Verified by` command and see it fail at the check after `releaseSelectionHydrations`.
- [x] 1.3 Implement D1 in `session-state-map.ts`, `app-store-session-state.ts`, `app-store-utils.ts` and `app-store.ts`. Pass the new `liveStatusOf` argument (`() => undefined`) in every `buildWorkspaceRecords` call in `apps/desktop/tests/unit/workspace-records.spec.ts`.
- [x] 1.4 Run both scenarios' `Verified by` commands and see them pass. Run `apps/desktop/tests/unit/workspace-records.spec.ts`, `apps/desktop/tests/core/thread-stop.spec.ts` and `apps/desktop/tests/core/sidebar-child-activity.spec.ts`; all pass. Commit and push.

## 2. The turn snapshot does not hold the run's end (D2)

- [x] 2.1 In `packages/pi-sdk-driver/test/turn-capture.test.mts`, write the test `a slow closing capture holds neither the end of the run nor the next message` exactly as its scenario says. Hold a boundary when it has `closing` and no `opening`. Record each boundary the observer receives as `opening` or `closing` with its run. Run the scenario's `Verified by` command and see it fail (no `runCompleted` within 1 second).
- [x] 2.2 Implement D2 in `packages/pi-sdk-driver/src/turn-capture.ts`.
- [x] 2.3 Run the scenario's `Verified by` command and see it pass. Run the whole file with `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test packages/pi-sdk-driver/test/turn-capture.test.mts` (with the `env -u` prefix of 0.4); every test passes. Commit and push.

## 3. A slow extension handler is logged (D3, D5)

- [x] 3.1 In `apps/desktop/tests/core/run-end.spec.ts`, write the test `slow end-of-run handlers are logged with their step, extension and duration` exactly as its scenario says, with the extension source of D7. Poll the log file until the three lines show, for at most 5 seconds. Run its `Verified by` command and see it fail (no log file).
- [x] 3.2 Add `packages/session-driver/src/end-of-run.ts` and its export (D3). Implement `packages/pi-sdk-driver/src/compat/pi-end-of-run-timing.ts`, the `onSlowEndOfRunStep` option and its two install points in `session-supervisor.ts`, the `runtime-entry.ts` notify and the `main-host-handlers.ts` handler (D3).
- [x] 3.3 Implement `apps/desktop/electron/diagnostics/end-of-run-log.ts` and wire it in `main.ts` (D5).
- [x] 3.4 Run the scenario's `Verified by` command and see it pass. Commit and push.

## 4. A late run end is logged (D4)

- [x] 4.1 In `apps/desktop/tests/core/run-end.spec.ts`, write the test `a run end that reaches the window late is logged` exactly as its scenario says, with the existing test hooks `holdSessionEvents` and `releaseSessionEvents`. Run its `Verified by` command and see it fail (no `window-state` line).
- [x] 4.2 Implement D4 in `app-store.ts`, with the `recordEndOfRunStep` option wired in `main.ts` (D5).
- [x] 4.3 Run the scenario's `Verified by` command and see it pass. Commit and push.

## 5. Finish

- [x] 5.1 Run every `Verified by` command in `specs/run-end/spec.md`; all pass.
- [x] 5.2 Run `pnpm check`. Fix what it reports in the files this change touched.
- [x] 5.3 Start the built app (`pnpm --filter @pi-gui/desktop run dev` or the build from `pnpm --filter @pi-gui/desktop build`) with a scripted or real model, send a message, and take a screenshot after the reply: no "Working" in the header or the transcript, Send in the composer, no spinner on the row. Report the screenshot path.
- [x] 5.4 Review the diff for unused code, duplicate paths and leftover debug output. Commit and push.
