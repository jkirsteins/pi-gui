## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Resolve conflicts in favour of `jk`; this change folder has no conflict. Run `pnpm install` once in the worktree.
- [ ] 0.2 Run `openspec validate resume-only-interrupted-threads --strict`. It must pass after the merge (it fails before it, because `task-state` on this branch lacks `jk`'s requirement).
- [ ] 0.3 Read `design.md` first. It has the names, texts and file paths, with `jk` line numbers. Use them as written.
- [ ] 0.4 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Driver: cards shown again and the replay (Decisions 1 to 4)

- [ ] 1.1 Write `packages/pi-sdk-driver/test/restored-questions.test.mts` with the tests "a card shown again comes from its record and keeps its mark until it closes" and "the same card asked again takes the answer given to the card shown again once" (`specs/user-questions`). Base the fixture on `question-records.test.mts`. Use a new `PiSdkDriver` on the same agent dir and catalog file for "a new driver on the same files". Run both `Verified by` commands and see them fail.
- [ ] 1.2 Replace `takeOpenQuestions` with `listOpenQuestions` in `packages/catalogs` (Decision 1).
- [ ] 1.3 Add `askUser` and `decisionType` to question records, `restored` to requests, and the `restored` outcome data (Decision 2).
- [ ] 1.4 Add `restoreQuestions` through every driver layer, `restorableQuestionIds`, `closeRestored`, `restoredRequestIds` and the hold in `startQueuedMessageWhenIdle` (Decision 3).
- [ ] 1.5 Add `restoredAnswerFor` and the replay in `createDialogPromise` (Decision 4). Run the two 1.1 commands until they pass, then `pnpm --filter @pi-gui/pi-sdk-driver test`. Commit and push.

## 2. App: answer, launch, lead notice, child notice (Decisions 5 and 6)

- [ ] 2.1 In `apps/desktop/tests/unit/cut-off-questions.spec.ts`, delete the tests of `cutOffQuestions` and `cutOffQuestionsNotice`, and replace "a cut-off lead is told to continue, and a question to ask again comes first" with "a cut-off lead is told to continue unless it shows a card again" (`specs/task-state`): `cutOffNotice(true, false)` is `CUT_OFF_TURN_NOTICE` with its exact text, and `(true, true)`, `(false, true)` and `(false, false)` are undefined. See it fail.
- [ ] 2.2 Write `apps/desktop/tests/unit/restored-card-child-notice.spec.ts` with "a child that shows a card again is reported when the answer's run ends" (`specs/child-completion-notice`). Build the owner with `createOrchestrationOwner` over a fake host, as `slow-worker-start.spec.ts` and `helper-auto-archive.spec.ts` do. Drive D's run with `handleChildSessionEvent` (`sessionUpdated` running, then idle) and wait with `childNoticesSettled()`. See it fail.
- [ ] 2.3 Add `restored-cards.ts` with `restoredAnswerText`, and `restoredAnswer` in `ThreadMessageDetails`. Add `respondToCard` and use it for the three driver calls; add `hasRestoredCard` and the `queueOnly` hold in `deliverBackgroundInstruction` (Decision 5).
- [ ] 2.4 Change `cut-off-questions.ts`, replace `tellCutOffThreads` with `restoreCardsAndTellCutOff`, add the `skip` set to `reportInterruptedChildRuns`, and add `ThreadPauseOwner.forget` (Decision 6). Run 2.1 and 2.2 until they pass. Commit and push.
- [ ] 2.5 Write `apps/desktop/tests/core/restored-cards.spec.ts` with "a card open at a kill comes back on each launch with no run, and its answer reaches the thread" (`specs/user-questions`). Take the scripted provider, `approve_design` and `killApp` from `apps/desktop/tests/core/reask-after-restart.spec.ts`; give `approve_design` the tabs "Proposal" and "Design". Log each model request with the thread's first user message, so requests can be told apart by thread. Detect the quit prompt by setting `__piQuitPromptAnswered` and patching `dialog.showMessageBox` to record calls, as `thread-pause.spec.ts` does. Send "Held note 5N" with `runOrchestrationRuntimeTool` for `send_message_to_thread`. Use no fixed waits: check "no request" after the "say barrier" reply. Run it until it passes.
- [ ] 2.6 Delete `apps/desktop/tests/core/reask-after-restart.spec.ts`. Move its test "startup goes on when the open question marks cannot be taken" into `restored-cards.spec.ts`, renamed "startup goes on when the catalog cannot be written", with the same steps and checks. Run `cut-off-lead.spec.ts` (both tests). Commit and push.

## 3. Quit and pause (Decision 8)

- [ ] 3.1 Write `apps/desktop/tests/unit/working-threads.spec.ts` with "only running threads without an open dialog are working" (`specs/thread-pause`). See it fail, then add `working-threads.ts`.
- [ ] 3.2 Add "pause and quit pauses working trees only, and a card thread is not continued" to `apps/desktop/tests/unit/thread-pause.spec.ts`, using its fake host and store. See it fail, then add `pauseAll(threads?)`.
- [ ] 3.3 Use `workingThreadRefs` and `workingThreadCount` in `app-store.ts` and `main.ts` (prompt, `before-quit`, `pauseForQuit`). Run 3.1, 3.2, the other tests of `thread-pause.spec.ts` (unit), and the `Verified by` commands of `specs/thread-pause` and of `openspec/specs/app-quit`. Commit and push.

## 4. Workflow and lifecycle (Decisions 9 and 10)

- [ ] 4.1 Add "a lead's card shown again after a launch is not sent or recorded again" to `apps/desktop/tests/unit/workflow-questions.spec.ts`. See it fail, then change `relayQuestions` and `mirrorQuestions`. Run the whole file. Commit and push.
- [ ] 4.2 Add "a merge answer on a merge card shown again joins the merge queue" to `plugins/lifecycle/test/lifecycle-merge-card.test.ts`, firing `message_end` with a custom message of type `pi-gui.thread-message` whose details hold `appSender: { kind: "pi-gui" }` and `restoredAnswer`, and a fake `gh` as the file's other tests do. See it fail, then add the handler. Run `pnpm --dir plugins/lifecycle test`. Commit and push.

## 5. Finish

- [ ] 5.1 Run the baseline checks in `docs/ci-baseline.md`. Fix every test that expected the old "ask these questions again" message.
- [ ] 5.2 Review the diff for leftover code: no caller of `takeOpenQuestions`, `cutOffQuestions`, `cutOffQuestionsNotice`, `tellCutOffThreads` or `runningThreadCount` may remain. Commit and push.
