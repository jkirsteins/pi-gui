# Tasks

The branch already holds most of the work for the first design. This plan ports it onto `origin/jk`. Write each scenario's test first, see it fail, then make it pass. All e2e tests are in `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`; run each with its scenario's `Verified by` command.

## 1. Merge the base branch

- [ ] 1.1 Merge `origin/jk` into the branch (no rebase). Resolve conflicts as follows. Take jk's side, then re-apply only what the tasks below keep:
  - `openspec/specs/sidebar-quick-answers/spec.md`: jk's file, unchanged (this change's delta is based on it).
  - `apps/desktop/contracts/ipc.ts`, `apps/desktop/electron/preload.ts`, `apps/desktop/electron/ipc/register-desktop-ipc.ts`: jk's side. Drop the branch's `answerQuickQuestion` channel.
  - `packages/session-driver/src/types.ts`: keep jk's `takesNote` and add `quickAnswerProgress` next to it.
  - `plugins/lifecycle/extensions/lifecycle.ts`: jk's side. Drop the branch's archive card changes and its `pi-gui:archive-task-failed` handler.
  - `apps/desktop/electron/orchestration/orchestration-runtime.ts`: jk's side (drop `archiveTaskFailedEvent`).
  - `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`: start from jk's file and port the branch's helpers in task 2.
  - `apps/desktop/tests/unit/question-dialogs.spec.ts`: keep jk's tests and the branch's test "quick answer progress text comes only from the sender's own entries".
  Run `pnpm check` and commit the merge.

## 2. Test lead and helpers

- [ ] 2.1 In `sidebar-quick-answers.spec.ts`, port from the branch: `groupInRow`, `recordRowStates` / `readRowStates`, `progressTextShown`, `progressLabel`, `expectProgress`, `archivedAtOf`, and the hook helpers `holdTaskArchive`, `releaseTaskArchive`, `failNextRuntimeAnswer`. Add `taskArchiveHeld(harness)` for the new hook (task 3.4). Remove `launchLead("done")` and everything for the archive card.
- [ ] 2.2 Replace the recorder check "exactly `[held, final]`" with a helper `expectOneStep(states, progress, final)`: the list has at least two entries; every entry but the last has `aria-busy` "true" and the visible progress text `progress`; the last entry equals `final`. The stage badge may change while the progress shows. Start the recorder only after the held state is fully shown.
- [ ] 2.3 Change the scripted lead as in design decision 7: the reply to the merge approval waits for the release file, writes `<userDataDir>/release.merged`, and returns a `set_stage` tool call `{ stage: "done", summary: "Merged PR #21." }` (stop reason `toolUse`); the next reply is text. The fake `gh` prints the PR with `state: "MERGED"` while `release.merged` exists. Return `stateFile` / `readTaskState` from `launchLead` as on the branch.

## 3. Progress text and the main call

- [ ] 3.1 Forward `quickAnswerProgress` in `packages/pi-sdk-driver/src/session-supervisor.ts` with the branch's `quickAnswerProgressOf` (design decision 2). Keep `quickAnswerProgressText` in `apps/desktop/contracts/question-dialogs.ts`.
- [ ] 3.2 In `plugins/lifecycle/extensions/lifecycle.ts`, `offerMerge`: add `quickAnswerProgress: { "Merge and archive": "Merging and archiving...", "Merge, keep open": "Merging..." }` to the select options and their type.
- [ ] 3.3 Add the `untilOutcome` flag to `answerQuestionCard` (`contracts/ipc.ts`, `electron/ipc/request-validation.ts` `expectCardAnswer`, `electron/conversation/app-store-composer.ts`) and `answerQuickQuestion` on `ConversationOwnerHost` (design decision 3). Port `AppStore.answerQuickQuestion`, the waiters, `settleQuickAnswer`, `noteQuickAnswerStatus` and its two calls, and `failNextRuntimeAnswerForTest` from the branch. Add a unit test in `apps/desktop/tests/unit/ipc-request-validation.spec.ts`, "a card answer keeps untilOutcome only when it is true", and run it.
- [ ] 3.4 Add `archiving` to the waiter and `noteTaskArchiveRequested(sessionRef)` (design decision 4). In `apps/desktop/electron/main.ts`, port the branch's bridge `archiveTask` and hooks, call `store.noteTaskArchiveRequested(sessionRef)` as the bridge's first statement, and add the hook `taskArchiveHeld()` (true while a request waits at the hold). Keep the call `store.settleQuickAnswer(sessionRef)` in `archiveThreads` in `app-store-workspace.ts`.

## 4. The row

- [ ] 4.1 Write the test "the quick answer is part of the thread row" as in its scenario. Read the background with `getComputedStyle(row).backgroundColor`, and `:hover` / `:focus-within` with `row.evaluate((el, s) => el.matches(s), selector)`.
- [ ] 4.2 Port the in-row layout from the branch into `sidebar.tsx`, `sidebar.css` and `actions.css` (design decision 1). Check that three options fit and wrap.
- [ ] 4.3 Update the tests "the quick answer is hidden for the open thread and in a collapsed folder" and "with the switch off a pending merge card stays out of the sidebar" to the reworded scenarios and run them.

## 5. Progress until the outcome lands

- [ ] 5.1 Write the test "not yet from the sidebar shows its answer until the card closes". Hold the reply with `slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], holdReply: true })`, wait for one call with `waitForMainIpcCalls`, then `expect.poll` the pending dialog count to 0. "The model got no input after its first reply": `modelInputs()` has length 1 after the release.
- [ ] 5.2 Port the renderer from the branch (design decision 6): `quickAnswerKey`, the `answering` map, the pending view and the in-row alert. `sendQuickAnswer` calls `api.answerQuestionCard(..., { requestId, option, untilOutcome: true })`.
- [ ] 5.3 Rewrite the test "merge from the sidebar sends merge-approved and closes the card" as in its scenario. `expect.poll` the pending dialog count to 0 after the model-input poll. After the release, poll the task state's stage to "done" and the row's badge to "Merged".
- [ ] 5.4 Write the test "merge and archive from the sidebar shows progress until the row leaves the list". Call `holdTaskArchive` before the click. After `releaseReply()`, poll `taskArchiveHeld(harness)` to true and the lead's status to not running, then check the held state. Then `releaseTaskArchive(harness)`, poll `archivedAtOf` to truthy, and check `expectOneStep(states, "Merging and archiving...", "absent")`.
- [ ] 5.5 Update the test "a press on a quick answer does not answer the card that replaces it" to hold and read `desktopIpc.answerQuestionCard`. The one answer it expects is `{ requestId: "replacement", option: "Not yet", untilOutcome: true }`. Run it with the replacement requirement's `Verified by` command.

## 6. Failures

- [ ] 6.1 Write the test "a runtime failure of a sidebar answer keeps the card and asks again" with `failNextRuntimeAnswer`. The alert is `groupInRow.locator("xpath=following-sibling::*[1][@role='alert']")`. Read the pending dialogs with `expect.poll`.
- [ ] 6.2 Write the test "a failed archive after merge and archive shows the failure in the row" with `holdTaskArchive`, `releaseReply()`, `taskArchiveHeld`, and `releaseTaskArchive(harness, "forced archive failure")`. The alert is `row.getByRole("alert")`.

## 7. Other tests and checks

- [ ] 7.1 In `apps/desktop/tests/core/remaining-responsive-actions.spec.ts`, test "a held quick answer runs once and a failure shows under its group": hold, count and release `desktopIpc.answerQuestionCard`. Run its `Verified by` command from `openspec/specs/action-feedback/spec.md`.
- [ ] 7.2 In `apps/desktop/tests/unit/remaining-action-calls.spec.ts`, replace `respondToHostUiRequest` with `answerQuestionCard` for `features/threads/sidebar.tsx`. Run the file.
- [ ] 7.3 Prove the visibility check still catches hidden progress text: in a scratch edit, append `.session-row__quick-answer .action-indicator__label { color: color-mix(in srgb, var(--text-strong) 0%, transparent) !important; }` to `apps/desktop/src/styles/sidebar.css` and run the Not yet test: it exits 1 with `Received: "transparent text"`. Do the same with `opacity: 0 !important` and with `display: none !important`. Revert.
- [ ] 7.4 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/question-dialogs.spec.ts apps/desktop/tests/unit/ipc-request-validation.spec.ts apps/desktop/tests/unit/archive-task-request.spec.ts`, the lifecycle plugin's tests (`cd plugins/lifecycle && node --test "test/**/*.test.ts"`), every test in `sidebar-quick-answers.spec.ts` and `merge-card.spec.ts`, `openspec validate sidebar-quick-answers-in-row --strict` and `pnpm check`, and verify all pass.
