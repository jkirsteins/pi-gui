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
