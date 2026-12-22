## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.
- [x] 0.4 Run Electron tests one command at a time. Never start a second `playwright test` or build in this worktree while one runs, and never run a test command in the background.

## 1. Identity and the start runner (Decisions 1 to 3)

- [x] 1.1 Write `apps/desktop/tests/unit/thread-start.spec.ts` with "a failed pi session removes the worktree, and a failed refresh still opens the thread" from `specs/thread-setup/spec.md`. See it fail.
- [x] 1.2 Add `CreateSessionOptions.sessionId` and pass it to `SessionManager.create` in `session-supervisor.ts` (Decision 1).
- [x] 1.3 Add `apps/desktop/contracts/thread-start.ts` and the new state fields, view value and view field (Decision 2).
- [x] 1.4 In `app-store-worktree.ts`, add `planWorktreeOptions` and `beginThreadStart`, give `createThreadSession` the step reporter and the preset ids, remove `launchThread`, and rewrite `startThread` and `startThreadFromPhone` (Decision 3). Add `putThreadStart`, `removeThreadStart` and `handOverThreadStart` to `WorkspaceOwnerHost` and implement them in `app-store.ts`. Run the 1.1 check.

## 2. Desktop (Decisions 4 to 6)

- [ ] 2.1 In `apps/desktop/tests/core/new-thread-start.spec.ts`, write "a held worktree start opens at once with its steps, then the thread opens and gets its reply" and "a worktree start that cannot create its worktree shows the error in the thread until dismissed", replacing the two tests named in design.md Decision 9. See them fail.
- [x] 2.2 Add `showThreadStart`, `selectThreadStart`, `dismissThreadStart`, `openStartedThread`, `setThreadStartHandOver`, the projection rule and the saved-view rule in `app-store.ts`; `windowsShowingThreadStart` and `selectedStartId` in `window-owner.ts`; the hand-over hook in `main.ts`; the two IPC channels with validation and preload entries (Decision 4).
- [x] 2.3 Add the `start` sidebar row kind in `contracts/thread-groups.ts` and `ThreadStartRow` (Decision 5), and `ThreadStartSurface` in `App.tsx` (Decision 6).
- [x] 2.4 Update `startThreadFromSurface` in `apps/desktop/tests/helpers/electron-app.ts` (Decision 9).
- [ ] 2.5 Run the 2.1 checks.

## 3. Measurement

- [ ] 3.1 In `new-thread-start.spec.ts`, write "a local and a worktree start record the time of each step". Add the `[thread-start]` log line (Decision 3) if 1.4 did not. Run its check and paste the printed table into the backlog task TASK-281.24 as an implementation note.

## 4. Phone (Decision 7)

- [x] 4.1 In `apps/desktop/tests/unit/phone-view.spec.ts`, write "a starting thread whose worktree step failed is listed as failed with the error in its transcript". See it fail.
- [ ] 4.2 In `apps/desktop/tests/core/remote-api.spec.ts`, give `launchPhoneApp` an `envOverrides` option and write "a phone start answers while pi is held, shows its setup, then gets its reply under the same id". See it fail.
- [x] 4.3 Change `projectThreads`, add `threadStartTranscript` in `phone-projection.ts`, and keep the subscribed key in `PhoneView` (Decision 7). Run the 4.1 and 4.2 checks.
- [x] 4.4 In `apps/desktop/tests/unit/phone-start.spec.ts`, change the rejected host's error to "Unknown workspace: P1" and delete "a phone start keeps the window where it is and a failed start removes its worktree". Run the `Verified by` commands of both phone start scenarios in `specs/desktop-remote-api/spec.md`.

## 5. Regression and close

- [ ] 5.1 Run every `Verified by` command in this change's specs.
- [ ] 5.2 Run, one at a time: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts apps/desktop/tests/unit/phone-view.spec.ts apps/desktop/tests/unit/phone-projection.spec.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/remaining-action-calls.spec.ts`, then `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-start.spec.ts apps/desktop/tests/core/new-thread-composer.spec.ts apps/desktop/tests/core/new-thread-auto-title.spec.ts apps/desktop/tests/core/auto-title-fallback.spec.ts apps/desktop/tests/core/new-thread-environment.spec.ts apps/desktop/tests/core/new-thread-project-picker.spec.ts apps/desktop/tests/core/runtime-process.spec.ts apps/desktop/tests/core/remaining-responsive-actions.spec.ts apps/desktop/tests/core/worktree-cleanup.spec.ts apps/desktop/tests/core/composer-image-limits.spec.ts apps/desktop/tests/core/remote-api.spec.ts apps/desktop/tests/core/start-thread-tool.spec.ts`. Fix every failure that this change caused; a test that read the selected thread right after `startThread` now waits for the composer first.
- [ ] 5.3 Run `pnpm check` (see `docs/ci-baseline.md`) and fix what it reports.
- [ ] 5.4 Review the diff: no second start path is left (`launchThread` is gone), the phone projection builds start entries only through `threadStartTranscript`, and no setup error reaches `withError`.
