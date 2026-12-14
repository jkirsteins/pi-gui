# Tasks

Write each test first and see it fail before the code that makes it pass. Every test name below is the one in its scenario's `Verified by` line. Decisions are in design.md.

## 1. Driver: a note for the extension

- [ ] 1.1 Write `packages/pi-sdk-driver/test/question-notes.test.mts` with the test "a note reaches the extension before the answer", as in the user-questions scenario "The note reaches the extension before the answer". Build it like `packages/pi-sdk-driver/test/confirm-tabs.test.mts`. Run it and see it fail.
- [ ] 1.2 Add `note?: string` to the `value` and `confirmed` variants of `HostUiResponse`, and `takesNote?: boolean` to the `select` variant of `HostUiRequest`, in `packages/session-driver/src/types.ts` (design.md decision 3).
- [ ] 1.3 In `packages/pi-sdk-driver/src/session-supervisor.ts`, `select`: set `takesNote: true` when `opts.onNote` is a function, and call it with a non-empty `note` inside `parseResponse` before returning the value, in a try/catch that logs. Carry `takesNote` into the desktop's pending dialog record as `quickAnswer` is carried. Accept an optional string `note` in `expectHostUiResponse` (`apps/desktop/electron/ipc/request-validation.ts`). Run 1.1 and see it pass.

## 2. Cards tick, untick and send

- [ ] 2.1 Add the helper `answerCard(window, option, text?)` to `apps/desktop/tests/helpers/question-cards.ts`: it clicks the card's option row (role checkbox) when `option` is given, fills the card's text field when `text` is given, and clicks `question-card-send`.
- [ ] 2.2 Write `apps/desktop/tests/core/question-card-toggle.spec.ts` with the four tests "a click ticks and unticks an option and never answers", "options can be ticked and sent with the keyboard alone", "send delivers the ticked option and the typed text together" and "text alone closes the card unanswered and reaches the thread as a reply", exactly as in their user-questions scenarios. Use the scripted model and a project tool `approve_design` as `apps/desktop/tests/core/reask-after-restart.spec.ts` does; give its confirmation two tabs for the third test. Run them and see them fail.
- [ ] 2.3 Rewrite `QuestionCard` in `apps/desktop/src/features/extensions/question-card.tsx` (decision 1), with its styles. Move the prompt-refine card into `RefineQuestionCard` in `apps/desktop/src/features/threads/`, keeping its markup and behavior, and use it in `new-thread-view.tsx`. Run `apps/desktop/tests/core/prompt-refine.spec.ts` and see it still pass.
- [ ] 2.4 Add the IPC call `answerQuestionCard` with `expectCardAnswer`, `appActions.answerCard`, and `answerQuestionCard` in `apps/desktop/electron/conversation/app-store-composer.ts` with the helper `deliverCardText` (decision 2). Wire `onSend` from `App.tsx` through `PendingQuestionCard`. Run 2.2 and see all four pass.
- [ ] 2.5 Update every e2e test that clicks `extension-dialog-confirm` or a question card's option button to use `answerCard` (find them with `rg "extension-dialog-confirm|question-card__option" apps/desktop/tests`). Update the tests behind the modified user-questions and epic-workflow scenarios to match their new text, including the re-ask test that ticks "SQLite" and types "half done" before the kill and checks that the new card starts empty. Run each modified scenario's `Verified by` command, and `apps/desktop/tests/core/question-cards.spec.ts`, `question-records.spec.ts` and `notifications.spec.ts`, and see them pass.
- [ ] 2.6 In `apps/desktop/contracts/question-dialogs.ts`, let `quickAnswerDialog` accept two or three options (decision 4). Rename and extend the unit test to "only a lone marked select with two or three options is a quick answer" as in its scenario; see it fail before the code change and pass after.
- [ ] 2.7 Change the `ask_user` tool description as in design.md decision 9.

## 3. Merge card: options, note and recorded approval

- [ ] 3.1 In `plugins/lifecycle/test/lifecycle-merge-card.test.ts`: replace the test "merge sends a displayed merge-approved message that starts a turn, not yet and closing send nothing" with "the merge options record the approval, not yet removes it, and a note reaches the lead"; the fake `select` calls the `onNote` from its options before it resolves. Update "a ready monitor lead is offered the merge card without waiting for the answer" for the new options and the `onNote` function. Run them and see them fail.
- [ ] 3.2 Add `mergeApproval` to `TaskState` and `readState`, and remove `archiveOffer`, in `plugins/lifecycle/src/state.ts` (decision 6). Change `offerMerge` and the workflow's automatic merge in `plugins/lifecycle/extensions/lifecycle.ts` (decision 5). Run 3.1 and the whole of `lifecycle-merge-card.test.ts` and see them pass.
- [ ] 3.3 Update `apps/desktop/tests/core/merge-card.spec.ts` to the scenario "The merge card in the app", and `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` to the new labels; delete its test "archive task from the sidebar archives the lead". Run both files and see them pass.

## 4. Done needs the user's approval

- [ ] 4.1 Write `plugins/lifecycle/test/lifecycle-done-approval.test.ts` with the four tests named in the task-stages scenarios "A merged pull request without a recorded approval shows the Done card", "A closed card approves nothing", "A Merge choice on the merge card approves Done for that pull request" and "An epic workflow lead's automatic merge approves Done, and its other endings ask for Mark done". Use the fake `pi`, fake `gh` and bus helpers of `lifecycle-merge-card.test.ts` and `lifecycle-close.test.ts`. In `lifecycle-close.test.ts`, rename and rewrite the tests "completing a task moves it to done after the user approves the card", "closing a task moves it to done after the user approves the card" and "the lead can switch a finished task between endings" as in their scenarios. Run them and see them fail.
- [ ] 4.2 Change `merged()` in `plugins/lifecycle/src/gates.ts` to read `state,number` and return the number (decision 6). Add the Done step to `setStage` and the `archiveAfterRun` handling on `agent_settled` in `lifecycle.ts` (decision 7). Delete the archive card: `plugins/lifecycle/src/archive-offer.ts`, its handler, and `plugins/lifecycle/test/archive-offer.test.ts` (decision 8). Run 4.1 and see all pass.
- [ ] 4.3 Make every other plugin test that calls `set_stage` with `stage: "done"` answer the Done card in its fake UI (find them with `rg 'stage: "done"' plugins/lifecycle/test`). Run `node plugins/lifecycle/bin/check.mjs` for the whole plugin test folder and see it pass.
- [ ] 4.4 Rewrite `apps/desktop/tests/core/archive-finished-task.spec.ts` to hold only the test "done and archive archives the lead and its workers and shows New thread", as in the task-archive scenario "Archive task". Make `apps/desktop/tests/core/task-done-stand-down.spec.ts` answer the Done card with "Done, keep open". Run both files and see them pass.
- [ ] 4.5 In `apps/desktop/tests/core/quiet-notifications.spec.ts`, replace the test "a finished task notifies once through its archive offer" with "a finished task notifies once through its Done card", as in its desktop-notifications scenario. Add a `"merged"` value to `makeTask`'s `gh` parameter whose fake `gh` prints `{"number":21,"state":"MERGED"}`. Start the lead at stage monitor and have the scripted model call `set_stage` with `stage: "done"` and a summary. Wait for the region named "PR #21 merged", then check the log holds exactly one entry for the lead, containing "PR #21 merged". Run `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a finished task notifies once through its Done card"` and see it pass. No product code changes for this.

## 5. Lead instructions

- [ ] 5.1 In `plugins/lifecycle/test/prompts.test.ts`, update "the lead's Done step leaves archiving to the app", and replace "the lead picks one of three endings and moves to done without asking" with "the lead proposes how a task ends and the user approves it on the Done card", as in their role-instructions scenarios. Run them and see them fail.
- [ ] 5.2 Change `plugins/lifecycle/prompts/lead.md` and the `set_stage` and `summary` descriptions in `lifecycle.ts` (decision 9). Run 5.1 and the whole of `prompts.test.ts` and see them pass.

## 6. Checks

- [ ] 6.1 Run `openspec validate cards-toggle-options-and-approved-done --strict` and `pnpm check`, and see both pass.
- [ ] 6.2 Run every scenario's `Verified by` command in this change and see each pass.
- [ ] 6.3 Verify on the real Electron app, as the desktop verification skill says: an `ask_user` card ticks, unticks and sends with text; a Done card after a merge archives the lead with "Done and archive".
