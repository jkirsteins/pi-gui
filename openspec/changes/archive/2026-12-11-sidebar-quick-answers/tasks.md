# Tasks

Read `design.md` first. It names every file, function, name and command. Run `pnpm install` once in the worktree before the first check. Write each test first, see it fail, then make it pass. Commit and push after each scenario that passes.

## 1. The mark travels from the plugin to the app

- [x] 1.1 Add `quickAnswer?: boolean` to the `select` request in `packages/session-driver/src/types.ts`, and copy the mark in the `select` builder of `createExtensionUiContext` in `packages/pi-sdk-driver/src/session-supervisor.ts` (design Decision 1). Verify with `pnpm --filter @pi-gui/session-driver run typecheck`, `pnpm --filter @pi-gui/session-driver run build` and `pnpm --filter @pi-gui/pi-sdk-driver run build`.
- [x] 1.2 Pass `quickAnswer: true` on the merge card in `offerMerge` and on the archive card in `plugins/lifecycle/extensions/lifecycle.ts` (design Decision 1). Verify with `env -u PI_GUI_PROCESS_ROLE pnpm --dir plugins/lifecycle test`; the existing merge card and archive tests must still pass.

## 2. Which cards qualify

- [x] 2.1 In `apps/desktop/tests/unit/question-dialogs.spec.ts` write the test "only a lone marked two-option select is a quick answer" exactly as the scenario says. Then add `QuickAnswerDialog` and `quickAnswerDialog` to `apps/desktop/contracts/question-dialogs.ts` (design Decision 2). Verify the scenario's command passes.

## 3. The switch

- [x] 3.1 Add `apps/desktop/src/features/threads/quick-answers-preference.ts`, the Settings row, the i18n keys in `en.ts` and `zh-CN.ts`, and the search keywords (design Decision 6). Verify with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/i18n.spec.ts`.

## 4. The sidebar row

- [x] 4.1 Create `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` with the shared launcher of design Decision 7 and the test "merge from the sidebar sends merge-approved and closes the card". See it fail. Then add `quickAnswer` to `ThreadListEntry` and `buildThreadSidebarModel` (design Decision 3), the `QuickAnswer` component and the row wiring in `sidebar.tsx` (design Decision 4), and the styles (design Decision 5). Verify the scenario's command passes.
- [x] 4.2 Write the test "archive task from the sidebar archives the lead". Keep the New thread screen after an archive (design Decision 8). Verify the scenario's command passes, and that `archive.spec.ts`, `thread-hierarchy-archive.spec.ts` and `thread-archive-stops-work.spec.ts` still pass.
- [x] 4.3 Write the test "the quick answer is hidden for the open thread and in a collapsed folder". Make it pass with the `hideQuickAnswer` prop and the `activeView` check of design Decision 4. Verify the scenario's command passes.
- [x] 4.4 Write the test "with the switch off a pending merge card stays out of the sidebar". Verify the scenario's command passes.

## 5. Close out

- [x] 5.1 Run `pnpm --filter @pi-gui/desktop run typecheck`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/question-dialogs.spec.ts`, and the core e2e files `apps/desktop/tests/core/merge-card.spec.ts`, `apps/desktop/tests/core/archive-finished-task.spec.ts`, `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` with the runner command the scenarios use. All must pass.

## Review fix round 1

Findings from "Review of PR #87" in `.pi/task/review-log.md` (reviewed at `bdc3a69e`). All five are accepted. All test edits are in `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` (called "the spec file" below) unless a task names another file. Run every changed test with the runner command the scenarios use (`<E2E> -g "<name>"`).

- [x] R1.1 Shared test setup (needed by R1.2 to R1.6). In the spec file:
  - Delete `setQuickAnswers`. Add `async function turnOnQuickAnswers(window: Page): Promise<void>`. It presses `desktopShortcut(",")`, waits for `getByTestId("settings-surface")` to be visible, clicks the "Experimental features" button in the "Settings sections" navigation, clicks the switch named "Answer simple questions from the sidebar", expects it checked, presses Escape and expects the surface hidden. `launchLead` calls it in place of `setQuickAnswers(window, true)`. This is finding 2: the switch is set through the visible Settings surface, as `apps/desktop/tests/AGENTS.md` requires. Design Decision 7's localStorage step is replaced.
  - In `launchLead`, add `const groupUnderRow = row.locator("xpath=following-sibling::*[1][@role='group']");` and return it. It is the element right after the lead's row, where `ThreadSessionRow` renders `QuickAnswer`. Keep `quickAnswer` (sidebar-wide) for checks that no group exists anywhere.
  - Give `providerSource` a second parameter `releasePath: string`. When `lastText(last)` includes `APPROVAL`, the reply waits until `releasePath` exists, polling with `existsSync` every 50 ms, exactly as the `HELD_PROMPT` branch in `apps/desktop/tests/core/merge-card.spec.ts` does. Every other reply finishes at once. `launchLead` passes `join(userDataDir, "release")` and returns `releaseReply = () => writeFile(releasePath, "")`. The model log line is still written before the wait.

- [x] R1.2 Finding 1 (a press can answer the replacement card). Code, in `apps/desktop/src/features/threads/sidebar.tsx`:
  - Render `<QuickAnswer key={quickAnswer.requestId} thread={thread} dialog={quickAnswer} />`. A new request then mounts new buttons. A press that started on the old button and ends on a new one fires no click.
  - In `QuickAnswer`, add `data-request-id={dialog.requestId}` to the group `div`, so a test can wait until the renderer shows a given request.
  - Helper, in `apps/desktop/tests/helpers/electron-app.ts`: in the wrapper that `wrapMainIpcChannels` installs, add `calls: unknown[][]` to the created `Control` (start `[]`) and push `args.slice(1)` in the handler, right after `invokeCount += 1` and before any delay or hold. Export `readMainIpcCallArgs(harness: DesktopHarness, channel: string): Promise<unknown[][]>`, which returns a copy of that list (`[]` when the channel is not wrapped).
  - Test: add `test("a press on a quick answer does not answer the card that replaces it", ...)` to the spec file. Steps: `launchLead("monitor", { quickAnswers: true })`; `openNewThread(window)`; read the one pending id as `answeredId` and expect `groupUnderRow` to have `data-request-id` = `answeredId`; `await slowMainIpc(harness, { channels: [desktopIpc.respondToHostUiRequest], hold: true })`; move the mouse to the center of the "Merge" button in `groupUnderRow` and call `window.mouse.down()`; `emitTestSessionEvents(harness, [...])` with a `hostUiRequest` of kind `dismiss` for `answeredId`, then a `hostUiRequest` of kind `select` with `requestId: "replacement"`, `title: MERGE_QUESTION`, `options: ["Merge", "Not yet"]`, `quickAnswer: true`, both with `sessionRef: lead`; expect `groupUnderRow` to have `data-request-id` = "replacement"; `window.mouse.up()`; click "Not yet" in `groupUnderRow`; define `responses = async () => (await readMainIpcCallArgs(harness, desktopIpc.respondToHostUiRequest)).map((args) => args[2])`; `await expect.poll(responses).toContainEqual({ requestId: "replacement", value: "Not yet" })`; then `expect(await responses()).toEqual([{ requestId: "replacement", value: "Not yet" }])`; finally `releaseMainIpc(harness, desktopIpc.respondToHostUiRequest)`. The last check is exact because one window's IPC calls reach main in send order: a wrong Merge answer, sent on release, would be recorded before "Not yet". It fails before the fix: the list starts with `{ requestId: "replacement", value: "Merge" }`. This adds a scenario (see the report to the lead).

- [x] R1.3 Finding 3 (merge check races the new card and a late row open). In the test "merge from the sidebar sends merge-approved and closes the card", after the click on "Merge" in `groupUnderRow`, replace the checks up to the row click with, in order:
  1. `await expect.poll(() => pendingDialogIds(window)).not.toContain(answeredId)`.
  2. `await expect(quickAnswer).toHaveCount(0)`. This is stable now: the approved turn is held, so the lead cannot offer a new card yet.
  3. The existing poll that model input `at(1)` equals `{ role: "user", text: APPROVAL }`.
  4. `await releaseReply()`, then `await expect.poll(async () => (await pendingDialogIds(window)).filter((id) => id !== answeredId).length).toBe(1)`: the lead's new merge card has arrived, well after every effect of the click.
  5. `await expectNewThreadScreen(window)` and `await expect(window.getByTestId("new-thread-composer")).toBeVisible()`. A row open caused by the click would have shown the Threads screen by now.
     Keep the row click and the last two checks as they are. The scenario text stays.

- [x] R1.4 Finding 4 (group may be on the wrong row). Every check that a group is shown, and every click on a quick-answer button, uses `groupUnderRow`, plus `await expect(quickAnswer).toHaveCount(1)`:
  - Merge test: `await expect(groupUnderRow).toHaveAccessibleName(MERGE_QUESTION)` replaces `expect(quickAnswer).toBeVisible()`; the button text check, the bounding boxes and the "Merge" click use `groupUnderRow`.
  - Archive test: `await expect(groupUnderRow).toHaveAccessibleName(ARCHIVE_QUESTION)`; the button text check and the "Archive task" click use `groupUnderRow`.
  - Switch test: the last check becomes `await expect(groupUnderRow).toHaveAccessibleName(MERGE_QUESTION)` plus the count of 1.
  - Hidden test: the two "visible" checks become the same pair.
    Checks that no group exists keep the sidebar-wide `quickAnswer`. The scenario texts already say "under the lead's row" and stay.

- [x] R1.5 Finding 5 (collapsed-folder guard is never exercised). Rewrite the middle of the test "the quick answer is hidden for the open thread and in a collapsed folder". After `openNewThread` and the check that the group is under the row:
  1. Hover `row` and click its button whose name starts with "Pin " (`row.getByRole("button", { name: /^Pin / })`). Wait until the lead's `pinnedAt` is set in `getDesktopState`.
  2. Click the folder's `.workspace-row__select`; expect `aria-expanded="false"`.
  3. `await slowMainIpc(harness, { channels: [desktopIpc.setSessionPinned], hold: true })`. Hover the pinned row (`row`) and click its button whose name starts with "Unpin ". `await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1)`.
  4. Expect `window.locator(`.workspace-group[data-workspace-id="${lead.workspaceId}"] .session-row[data-session-id="${lead.sessionId}"]`)` to have count 1 and to contain a status whose name starts with "Unpinning" (`getByRole("status", { name: /^Unpinning/ })`), and expect `quickAnswer` to have count 0. This is the row listed in a collapsed folder because of its action feedback, the case `hideQuickAnswer` exists for. Follow "an unpinned thread in a collapsed folder keeps a row for its feedback" in `apps/desktop/tests/core/responsive-actions.spec.ts`.
  5. `await releaseMainIpc(harness, desktopIpc.setSessionPinned)`; expect `row` to have count 0 and `quickAnswer` to have count 0.
  6. Expand the folder as today and expect the group under the row (R1.4 pair).
     Keep the opening checks and the final row-click checks. Check that the test fails when `hideQuickAnswer={collapsed}` is removed from `WorkspaceFolderContent`, then put it back. This changes scenario 4's wording (see the report to the lead).

- [x] R1.6 Run the five tests of the spec file (the four scenarios plus R1.2's), then `merge-card.spec.ts`, `archive-finished-task.spec.ts` and `responsive-actions.spec.ts` with the runner command, and `pnpm --filter @pi-gui/desktop run typecheck`. Run the spec file 3 times in a row (`--repeat-each 3`). All must pass.

## Review fix round 2

Findings from the second pass of "Review of PR #87" (at `851b0a7f`). Both are accepted. No scenario text changes.

- [x] R2.1 Finding 1: the replacement test can pass on the unfixed component. I checked the claim in the code. `handleSessionEvent` emits a full state in its `finally` for every event. `removePendingExtensionDialog` also calls `emit()` for a dismiss. `WindowOwner.pushState` sends each emit at once. So the renderer gets a state with no dialog before the state with the replacement. If React commits it, the pressed button unmounts, and the test passes without the key. No single existing event can swap one pending dialog for another. The fix makes the swap reach the renderer as one state push:
  - `apps/desktop/electron/application/app-store.ts`: add the field `private publishHeld = false;`. At the top of `emit()`, add `if (this.publishHeld) return this.state;` with the comment "A test batch publishes once, at its end." Next to `emitTestSessionEvent`, add `async emitTestSessionEvents(events: readonly SessionDriverEvent[]): Promise<void>`. It calls `await this.initialize()`, sets `this.publishHeld = true`, calls `await this.handleSessionEvent(event)` for each event in order inside `try`, sets `this.publishHeld = false` in `finally`, and then calls `this.emit()` once.
  - `apps/desktop/electron/main.ts`: next to the `emitSessionEvent` test hook, add `emitSessionEventsInOnePublish: (events: readonly SessionDriverEvent[]) => store.emitTestSessionEvents(events)`.
  - `apps/desktop/tests/helpers/electron-app.ts`: add `export async function emitTestSessionEventsInOnePublish(harness: DesktopHarness, events: readonly SessionDriverEvent[]): Promise<void>`. It calls the new hook once, with the whole list, in one `electronApp.evaluate`, and throws "Test session-event batch hook is unavailable" when the hook is missing. Leave `emitTestSessionEvents` unchanged: other specs rely on one publish per event.
  - In the test "a press on a quick answer does not answer the card that replaces it", call `emitTestSessionEventsInOnePublish` with the same two events (dismiss, then the replacement select) in place of `emitTestSessionEvents`. Nothing else changes.
  - Check that the test fails when `key={quickAnswer.requestId}` is removed from `<QuickAnswer>` in `sidebar.tsx`: run it 3 times (`--repeat-each 3`) without the key. Every run must fail on the exact responses check with a first entry `{ requestId: "replacement", value: "Merge" }`. Then put the key back and run it 3 times; every run must pass.

- [x] R2.2 Finding 2: name and count checks do not prove that the group is visible. Accepted: `toHaveAccessibleName` and `toHaveCount` pass for a clipped 0x0 element. In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`, put `await expect(groupUnderRow).toBeVisible();` right before each `await expect(groupUnderRow).toHaveAccessibleName(...)` (5 places at `851b0a7f`: the merge, archive and switch tests, and the two expanded-folder checks of the hidden test). Keep the name check and the sidebar count of 1.

- [x] R2.3 Run the 5 tests of `sidebar-quick-answers.spec.ts` 3 times in a row (`--repeat-each 3`), then `merge-card.spec.ts`, `archive-finished-task.spec.ts`, `responsive-actions.spec.ts` and `collapsed-folder-activity.spec.ts` once with the runner command, and `pnpm --filter @pi-gui/desktop run typecheck`. All must pass.

## Review fix round 3

Finding from "Fix round 2 at dac9f37b" in `.pi/task/review-log.md`. Accepted. No scenario text changes.

- [x] R3.1 Hooks are installed for any non-empty `PI_APP_TEST_MODE`. Checked: `apps/desktop/electron/main.ts` guards the `__PI_APP_TEST_HOOKS` block with `if (process.env.PI_APP_TEST_MODE)`, but `resolveAppTestMode` (same file) treats only `foreground` and `background` as test mode. So `false` or `unsupported` installs every hook, including the new batch hook. Every test launch sets `foreground` or `background` (`launchDesktop` defaults to `foreground`; production and perf specs pass `background`). The only launches with other values are the "retains normal behavior" tests in `app-lifecycle.spec.ts`, which use no hooks.
  - Change, in `apps/desktop/electron/main.ts`: `if (process.env.PI_APP_TEST_MODE) {` -> `if (appTestMode) {`. `appTestMode` is the resolved mode declared near the top of the file.
  - Regression check, in `apps/desktop/tests/core/app-lifecycle.spec.ts`, test "retains normal behavior when PI_APP_TEST_MODE is ${label}": right after `launchLifecycleApp(value)`, add `expect(await harness.electronApp.evaluate(() => "__PI_APP_TEST_HOOKS" in globalThis)).toBe(false);`. It fails before the change for the "invalid" case (`unsupported`).

- [x] R3.2 Run with the runner command: `app-lifecycle.spec.ts` (all cases); then these specs, which use the hooks in a test launch: `sidebar-quick-answers.spec.ts` (`emitSessionEvent` and the batch hook), `collapsed-folder-activity.spec.ts` (`emitSessionEvent`), `shared-mcp-servers.spec.ts` (`mcpServers`), `runtime-process.spec.ts` (`runtimeProcesses`). Then `pnpm --filter @pi-gui/desktop run typecheck`. All must pass.
