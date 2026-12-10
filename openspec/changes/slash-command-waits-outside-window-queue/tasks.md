## 1. Test first

- [x] 1.1 In `apps/desktop/tests/core/runtime-process.spec.ts`, after the test "a slash command sent while pi starts runs once it is ready", add the test "window actions work while a slash command waits for pi to start". Copy that test's setup. In the first rig, create threads "Wait B" and then "Wait A" with `createNamedThread`, so "Wait A" is selected at relaunch. Relaunch with `PI_APP_TEST_RUNTIME_START_GATE` held.
- [x] 1.2 In the test: expect the header to show "Wait A". Fill the composer with `/record-run` and press Enter. Expect `status(rig.window)` to contain "Starting pi...". Press `desktopShortcut(",")` and expect `settings-surface` to be visible with `{ timeout: 5_000 }`. Press Escape to close Settings. Click "Wait B" with `clickSession` (import it from `../helpers/electron-app`) and expect `.chat-header__title` to have the text "Wait B" with `{ timeout: 5_000 }`. Expect `existsSync(startGate)` to be true and `runs()` to be 0. Settings opens before B is selected because selecting B holds the queue until pi starts (TASK-281.8, out of scope).
- [x] 1.3 Then remove the gate file. `expect.poll(runs).toBe(1)`. Select "Wait A" with `selectSession`, expect `status(rig.window)` to have count 0, and expect `runs()` to be 1.
- [x] 1.4 Run the new test and confirm it fails at the 5 second header check before the fix.

## 2. Wait outside the window queue

- [x] 2.1 In `apps/desktop/electron/conversation/app-store-composer.ts`, add `waitForComposerCommands(sessionRef: SessionRef | undefined, textInput: string): Promise<void>` to the owner interface and its implementation, next to `composerSubmitNeedsSenderView`. It awaits `store.ensureSessionReady(sessionRef, { refreshCommands: true })` only when: `sessionRef` is set, `textInput.trim()` starts with "/", `store.sessionFromState(sessionRef)` is set, `store.mcpSendBlock(sessionRef)` returns nothing, and `store.conversationState.sessionCommandsBySession.has(sessionKey(sessionRef))` is false. Otherwise it returns at once.
- [x] 2.2 In `apps/desktop/electron/application/app-store.ts`, add `waitForComposerCommands` next to `composerSubmitNeedsSenderView`, delegating to `this.conversationOwner`.
- [x] 2.3 In `apps/desktop/electron/ipc/register-desktop-ipc.ts`, add `"waitForComposerCommands"` to the picked conversation owner methods. In the `submitComposer` handler, after `noteSend`, make the handler async: `await owners.conversation.waitForComposerCommands(target, text);`, then choose `run` or `immediate` with `composerSubmitNeedsSenderView` as today. Update the comment above the dispatch: it waits for the thread's commands outside the queue, so the choice is made with known commands.
- [x] 2.4 Leave `submitComposerToSession` and `composerSubmitNeedsSenderView` unchanged.

## 3. Verify

- [x] 3.1 Run the new test and confirm it passes: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "window actions work while a slash command waits for pi to start"`.
- [x] 3.2 Run the existing checks that cover this path and confirm they pass: the tests "a slash command sent while pi starts runs once it is ready", "the window keeps reacting while an extension blocks its family's process" and "another family's thread streams a reply while one family is blocked" in the same spec file, and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/composer-submit-dispatch.spec.ts`.
- [x] 3.3 Run the repository baseline checks from `docs/ci-baseline.md` (typecheck and lint) for `apps/desktop`.
