## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once in the worktree (it has no `node_modules`).
- [ ] 0.2 Read `design.md` first. It has the names, texts and file paths. Use them as written.
- [ ] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Driver: cards shown again and the replay (Decisions 1 to 5)

- [ ] 1.1 Write `packages/pi-sdk-driver/test/restored-questions.test.mts` with the tests "a card shown again comes from its record and keeps its mark until it closes" and "the same card asked again takes the answer given to the card shown again once" (the two driver scenarios in `specs/user-questions`). Base the fixture on `question-records.test.mts`. Use a new `PiSdkDriver` on the same agent dir and catalog file for "a new driver on the same files". Run both `Verified by` commands and see them fail.
- [ ] 1.2 Replace `takeOpenQuestions` with `listOpenQuestions` in `packages/catalogs` (Decision 1).
- [ ] 1.3 Add `askUser` to the select question record, `restored` to select and confirm requests, and the `restored` outcome data (Decisions 2 and 3).
- [ ] 1.4 Add `restoreQuestions` to `SessionDriver`, `PiSdkDriver`, `SessionSupervisor`, the process protocol list and `RuntimeDriver`; add `restorableQuestionIds`, `closeRestored`, `restoredRequestIds` and the hold in `startQueuedMessageWhenIdle` (Decision 4).
- [ ] 1.5 Add `restoredAnswerFor` and the replay in `createDialogPromise` (Decision 5). Run the two 1.1 commands until they pass. Run `pnpm --filter @pi-gui/pi-sdk-driver test` and the `Verified by` commands of the `user-questions` scenarios that use `question-records.test.mts` and `question-notes.test.mts`. Commit and push.

## 2. App: answer message, launch, quit (Decisions 6 to 9)

- [ ] 2.1 Write `apps/desktop/tests/core/restart-resume.spec.ts` with the tests "after a kill only the thread cut off mid-step continues and a waiting card comes back once per launch" (`specs/restart-resume`) and "the answer to a card shown again reaches its thread as a message and the same card asked again takes it" (`specs/user-questions`). Take the scripted provider, `pick_db`, `approve_design` and `killApp` from `reask-after-restart.spec.ts`. Give `approve_design` the tabs "Proposal" and "Design". Add the project tool `slow_step`, which waits while a gate file exists. Log each request with its first user message so a request can be told apart by thread. Answer the quit prompt check by patching `dialog.showMessageBox` as `thread-pause.spec.ts` does. Send "Held note 5N" with `runOrchestrationRuntimeTool` for `send_message_to_thread`. Run both `Verified by` commands and see them fail.
- [ ] 2.2 Add `restart-resume.ts` with `STOPPED_NOTE` and `restoredAnswerText`, and `restoredAnswer` in `ThreadMessageDetails` (Decision 6). Delete `cut-off-questions.ts`.
- [ ] 2.3 Add `respondToCard` and use it in `sendHostUiResponse`, `answerDialog` and `cancelPendingDialogsForSession`. Add `hasRestoredCard` and the `queueOnly` hold in `deliverBackgroundInstruction` (Decision 6).
- [ ] 2.4 Replace `takeOpenQuestions`, `reaskCutOffQuestions` and the launch call of `reportInterruptedChildRuns` with `restoreAndContinue` and `continueCutOffRun`; add `ThreadPauseOwner.forget` and the `skip` set of `reportInterruptedChildRuns` (Decision 7).
- [ ] 2.5 Add `workingThreadRefs`, `workingThreadCount` and `markCatalogRunning`; use them in `main.ts` for the quit prompt, `before-quit` and the quit flush; change `pauseForQuit` and `ThreadPauseOwner.pauseAll(threads?)` (Decisions 8 and 9).
- [ ] 2.6 Run the two 2.1 commands until they pass. Delete `apps/desktop/tests/core/reask-after-restart.spec.ts` and `apps/desktop/tests/unit/cut-off-questions.spec.ts`. Move the test "startup goes on when the open question marks cannot be taken" into `restart-resume.spec.ts`, renamed "startup goes on when the open question marks cannot be written", with the same steps and checks. Commit and push.

## 3. Child notices, quit and pause (specs `child-completion-notice`, `thread-pause`, `runtime-status`)

- [ ] 3.1 In `apps/desktop/tests/core/child-completion-notice.spec.ts`, replace the test "a worker run cut off by quitting is reported after restart" with "worker runs cut off by quitting are reported once, when they end after restart". Its server holds C's first request open and answers C's next request with "Back 7X" when the test lets it. Give the rig a project extension with the tool `pick_db` (as in `restart-resume.spec.ts`); the server makes D call `pick_db`, and after the tool result replies "D done 4Q". Run its `Verified by` command until it passes.
- [ ] 3.2 Add the test "pause and quit does not wait for a thread waiting on a card" to `apps/desktop/tests/core/thread-pause.spec.ts`, reusing the file's rig and a project extension with `pick_db` and `approve_design`. Run its `Verified by` command until it passes.
- [ ] 3.3 Run the `Verified by` commands of every scenario in `specs/thread-pause`, `specs/runtime-status` and `specs/child-completion-notice` of this change, and of `openspec/specs/thread-pause`, `openspec/specs/app-quit` and `openspec/specs/runtime-recovery`. Fix what fails. Commit and push.

## 4. Workflow and lifecycle (Decisions 10 and 11)

- [ ] 4.1 Add the test "a lead's card shown again after a launch is not sent or recorded again" to `apps/desktop/tests/unit/workflow-questions.spec.ts`. See it fail, then change `relayQuestions` and `mirrorLeadQuestions` (Decision 10). Run it and the other tests of the file. Commit and push.
- [ ] 4.2 Add the test "a merge answer on a merge card shown again records the approval" to `plugins/lifecycle/test/lifecycle-merge-card.test.ts`, firing `message_end` with a custom message of type `pi-gui.thread-message` whose details hold `appSender: { kind: "pi-gui" }` and `restoredAnswer`. See it fail, then add the `message_end` handler (Decision 11). Run `pnpm --dir plugins/lifecycle test`. Commit and push.

## 5. Finish

- [ ] 5.1 Run the baseline checks in `docs/ci-baseline.md` and the whole core e2e lane (`pnpm e2e`). Fix every test that expected a launch to leave a cut-off thread idle or to send the old "pi-gui stopped while this thread waited" message.
- [ ] 5.2 Review the diff for leftover code: no caller of `takeOpenQuestions`, `cutOffQuestions`, `cutOffQuestionsNotice` or `runningThreadCount` may remain. Commit and push.
