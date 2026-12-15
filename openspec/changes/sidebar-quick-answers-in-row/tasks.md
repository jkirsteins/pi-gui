# Tasks

Write each scenario's test first, see it fail on the current code, then make it pass. All e2e tests are in `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` and use its `launchLead` helper. Run each with its scenario's `Verified by` command.

## 1. Test helpers

- [ ] 1.1 In `sidebar-quick-answers.spec.ts`, replace `groupUnderRow` (the row's following sibling) with `groupInRow = row.getByRole("group")` scoped to the lead's `.session-row` element, and use it in every test.
- [ ] 1.2 Add a helper `recordRowStates(window, sessionId)` that installs a `MutationObserver` on `document.body` (subtree, child list, attributes, character data) and, on every callback, pushes one string for the lead's row when it differs from the last one: `absent`, or `badge|groupName|ariaBusy|statusText` (stage badge text, the in-row group's `aria-label`, its `aria-busy`, and the visible progress text). Add `readRowStates(window)` that returns the list. Start it only after the held state is fully shown (the progress text is visible). A scenario's "records only the held state and then the final state" means: the list read after the final state is exactly `[held, final]`.
- [ ] 1.3 Add helpers `holdTaskArchive(harness)`, `releaseTaskArchive(harness, failWith?)` and `failNextRuntimeAnswer(harness, message)` that call the main test hooks of the same names (design decision 5).

## 2. Progress text and the main call

- [ ] 2.1 Add `quickAnswerProgress` to the `select` HostUiRequest in `packages/session-driver/src/types.ts`, and forward it in `packages/pi-sdk-driver/src/session-supervisor.ts` only when `quickAnswer` is true and every value is a string (design decision 2).
- [ ] 2.2 In `plugins/lifecycle/extensions/lifecycle.ts`, pass `quickAnswerProgress: { Merge: "Merging..." }` on the merge card and `quickAnswerProgress: { [ARCHIVE_OPTION]: "Archiving..." }` on the archive card.
- [ ] 2.3 Add the IPC channel `answerQuickQuestion` (`contracts/ipc.ts`, `electron/preload.ts`, `electron/ipc/register-desktop-ipc.ts` with `immediate` and `expectHostUiResponse`) and `AppStore.answerQuickQuestion` with its outcome waiters (design decisions 3 and 4), including `settleQuickAnswer(sessionRef, error?)` and its call in `archiveThreads`.
- [ ] 2.4 In `apps/desktop/electron/main.ts`, change the bridge `archiveTask` and add the hooks `holdTaskArchive`, `releaseTaskArchive` and `failNextRuntimeAnswer`, with `AppStore.failNextRuntimeAnswerForTest` (design decision 5).

## 3. The row

- [ ] 3.1 Write the test "the quick answer is part of the thread row" as in its scenario. Read the background with `getComputedStyle(row).backgroundColor`, and `:hover` / `:focus-within` with `row.evaluate((el, s) => el.matches(s), selector)`. Move the layout checks out of the old test "merge from the sidebar sends merge-approved and closes the card" into this test.
- [ ] 3.2 In `apps/desktop/src/features/threads/sidebar.tsx` and `apps/desktop/src/styles/sidebar.css`, move the group into the row as a grid item (design decision 1).
- [ ] 3.3 Update the tests "the quick answer is hidden for the open thread and in a collapsed folder" and "with the switch off a pending merge card stays out of the sidebar" to the reworded scenarios ("in the lead's row") and run them.

## 4. Progress until the outcome lands

- [ ] 4.1 Write the test "keep open from the sidebar shows its answer until the card closes". Hold the reply with `slowMainIpc(harness, { channels: [desktopIpc.answerQuickQuestion], holdReply: true })` and release it with `releaseMainIpc`. Read `archiveOffer` from `<worktree>/.pi-gui/bundled-plugins/lifecycle/state.json` (`launchLead` must return the worktree path).
- [ ] 4.2 Add `quickAnswerKey` in `apps/desktop/src/app/actions/action-keys.ts`, the `answering` entries, the pending view and the in-row error alert in `sidebar.tsx` (design decision 6). Switch the sidebar from `respondToHostUiRequest` to `api.answerQuickQuestion`.
- [ ] 4.3 Rewrite the test "merge from the sidebar sends merge-approved and closes the card" as in its new scenario. Before the click, read the task state file, and write it back with `stage: "done"`. Hold the reply with the existing release file and release it with `releaseReply()`. Wait until the row's stage badge says "Merged" while "Merging..." still shows, then start `recordRowStates`, then release.
- [ ] 4.4 Rewrite the test "archive task from the sidebar archives the lead" as in its new scenario, with `holdTaskArchive` / `releaseTaskArchive`.
- [ ] 4.5 Update the test "a press on a quick answer does not answer the card that replaces it" to hold and read `desktopIpc.answerQuickQuestion`, and run it with the replacement requirement's `Verified by` command.

## 5. A failed archive

- [ ] 5.1 Write the test "a failed archive from the sidebar shows the failure and the question again". The alert is `groupInRow.locator("xpath=following-sibling::*[1][@role='alert']")`.
- [ ] 5.2 In `apps/desktop/electron/orchestration/orchestration-runtime.ts`, emit `archiveTaskFailedEvent` when `archiveTask` fails. In the lifecycle plugin, move the archive offer into `offerArchive(ctx)` and offer it again on this thread's `pi-gui:archive-task-failed` (design decision 5).

- [ ] 5.3 Write the test "a runtime failure of a sidebar answer keeps the card and asks again" as in its scenario, with `failNextRuntimeAnswer`. Before decision 3 is in place (the sidebar still calls `respondToHostUiRequest`), it fails: the card vanishes and no alert shows.

## 6. Other tests and checks

- [ ] 6.1 In `apps/desktop/tests/core/remaining-responsive-actions.spec.ts`, test "a held quick answer runs once and a failure shows under its group": hold, count and release `desktopIpc.answerQuickQuestion` instead of `respondToHostUiRequest`. Run its `Verified by` command from `openspec/specs/action-feedback/spec.md`.
- [ ] 6.2 In `apps/desktop/tests/unit/remaining-action-calls.spec.ts`, add `answerQuickQuestion` to the call list and to `features/threads/sidebar.tsx`, and remove `respondToHostUiRequest` from `sidebar.tsx`. Run the file.
- [ ] 6.3 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/question-dialogs.spec.ts apps/desktop/tests/unit/archive-task-request.spec.ts`, the lifecycle plugin's tests (`cd plugins/lifecycle && node --test "test/**/*.test.ts"`), every test in `sidebar-quick-answers.spec.ts`, `openspec validate sidebar-quick-answers-in-row --strict` and `pnpm check`, and verify all pass.

## Review fix round 1

E2E commands below use the core/background env of the scenarios' `Verified by` lines: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "<test name>"`. No scenario text and no `Verified by` command changes in this round.

- [ ] RF1.1 (rule 1: demonstrated defect. `dialog.quickAnswerProgress?.[option]` reads inherited properties, so an option named `constructor` gets the progress text `function Object() { [native code] }` in the renderer, and main waits for a run or archive that never comes; reproduced in `/tmp/pi-review-147.qP712w/repro-progress-key.log` and `repro-progress-wait-and-test-race.log`.) One helper decides the progress text for main and the renderer:
  - In `apps/desktop/contracts/question-dialogs.ts`, add and export, right after `quickAnswerDialog`:
    ```ts
    /** The sender's progress text for an option; only the map's own entries count. */
    export function quickAnswerProgressText(
      dialog: QuickAnswerDialog,
      option: string,
    ): string | undefined {
      const progress = dialog.quickAnswerProgress;
      return progress && Object.hasOwn(progress, option) ? progress[option] : undefined;
    }
    ```
  - In `apps/desktop/electron/application/app-store.ts`, `answerQuickQuestion`: replace `dialog.quickAnswerProgress?.[option] !== undefined` with `quickAnswerProgressText(dialog, option) !== undefined`. Add `quickAnswerProgressText` to the existing import from `../../contracts/question-dialogs`.
  - In `apps/desktop/src/features/threads/sidebar.tsx`: in `sendQuickAnswer` replace `dialog.quickAnswerProgress?.[option] ?? "Answering..."` with `quickAnswerProgressText(dialog, option) ?? "Answering..."`; in `QuickAnswer` replace `answering.dialog.quickAnswerProgress?.[answering.option] ?? "Answering..."` with `quickAnswerProgressText(answering.dialog, answering.option) ?? "Answering..."`. Import it from `../../../contracts/question-dialogs` next to `splitQuestionTitle`. After this, no code outside the helper indexes `quickAnswerProgress` (check with `rg "quickAnswerProgress\?\.\[|quickAnswerProgress\[" apps/desktop`: no match outside `question-dialogs.ts`).
  - Regression test: in `apps/desktop/tests/unit/question-dialogs.spec.ts`, add the test "quick answer progress text comes only from the sender's own entries". Build a select dialog `{ kind: "select", requestId: "r", title: "Task done. Archive this thread?", options: ["Archive task", "constructor"], quickAnswer: true, quickAnswerProgress: { "Archive task": "Archiving..." } }`. Expect `quickAnswerProgressText` to return "Archiving..." for "Archive task", and `undefined` for "constructor", "toString", "__proto__" and "Keep open". Expect `undefined` for "Archive task" on the same dialog without `quickAnswerProgress`. It fails before the fix because the helper does not exist; to see the bug itself, temporarily change the helper body to `return dialog.quickAnswerProgress?.[option];` and see the "constructor" expectation fail, then restore it. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts`.
  - Re-run the reviewer's repro in a scratch copy (not in the worktree): rename `KEEP_OPTION` to "constructor" in `plugins/lifecycle/extensions/lifecycle.ts` and "Keep open" to "constructor" in the test "keep open from the sidebar shows its answer until the card closes". Its e2e command must now exit 0 (the group is named "... Answering..." and clears after the release).

- [ ] RF1.2 (rule 3: the Review bar covers "the visible progress text", and hiding the label with `.session-row__quick-answer .action-indicator__label { display: none !important; }` left the Keep open test green; `/tmp/pi-review-147.qP712w/mutation-progress.log`. `toContainText` and the recorder's `textContent` ignore visibility.) In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`:
  - Add next to `groupInRow` in each test that needs it (or as a helper `progressLabel(group: Locator) => group.locator(".action-indicator__label")`): the label locator `groupInRow.locator(".action-indicator__label")`.
  - In the tests "merge from the sidebar sends merge-approved and closes the card", "archive task from the sidebar archives the lead", "keep open from the sidebar shows its answer until the card closes" and "a failed archive from the sidebar shows the failure and the question again", replace every `await expect(groupInRow).toContainText("<text>")` for "Merging...", "Archiving..." or "Answering..." with these two lines: `await expect(progressLabel(groupInRow)).toBeVisible();` and `await expect(progressLabel(groupInRow)).toHaveText("<text>");`.
  - In `recordRowStates`, record the label text only when it is visible: replace `group?.querySelector(".action-indicator__label")?.textContent ?? ""` with `(() => { const label = group?.querySelector(".action-indicator__label"); return label?.checkVisibility() ? (label.textContent ?? "") : ""; })()`. The expected recorder lists stay as they are.
  - Prove it: in a scratch edit, add the reviewer's rule `.session-row__quick-answer .action-indicator__label { display: none !important; }` at the end of `apps/desktop/src/styles/sidebar.css` and run the e2e commands of the merge, archive and keep open tests: each must exit 1 at a `toBeVisible` of the label. Revert the scratch edit and see all three pass.

- [ ] RF1.3 (rule 1 and rule 5, `apps/desktop/tests/AGENTS.md`: "Wait on the app's real state, not on what happens to be visible". The archive test reads the pending dialogs once after renderer-only progress shows; with `slowMainIpc(harness, { channels: [desktopIpc.answerQuickQuestion], delayMs: 2000 })` before the click it failed with 1 dialog while the product was right; `/tmp/pi-review-147.qP712w/repro-archive-test-race.log`.) In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`:
  - Test "archive task from the sidebar archives the lead": replace `expect(await pendingDialogCount(window)).toBe(0);` with `await expect.poll(() => pendingDialogCount(window)).toBe(0);`, and move it to directly after the click on "Archive task", before the UI assertions. `recordRowStates` still starts after it and after the label checks.
  - Test "merge from the sidebar sends merge-approved and closes the card" has the same one-shot read after the model-input poll (main removes the card after the runtime replies, which can land after the plugin starts the turn). Replace `expect(await pendingDialogCount(window)).toBe(0);` there with `await expect.poll(() => pendingDialogCount(window)).toBe(0);` at the same place.
  - Prove it: in a scratch edit, add `await slowMainIpc(harness, { channels: [desktopIpc.answerQuickQuestion], delayMs: 2000 });` directly before the click on "Archive task" in the archive test and run its e2e command: it must exit 0. Remove the scratch edit.

- [ ] RF1.4 Commit the test, helper and product changes of RF1.1 to RF1.3 together with this `tasks.md` edit, push, then run every test in `sidebar-quick-answers.spec.ts`, `apps/desktop/tests/unit/question-dialogs.spec.ts`, `openspec validate sidebar-quick-answers-in-row --strict` and `pnpm check`, and verify all pass.

No finding was refuted.
