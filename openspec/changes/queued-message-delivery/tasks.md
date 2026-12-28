## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once.
- [x] 0.2 Read `design.md`. Use its names, texts and file paths as written. Write each test first and see it fail for the reason the task gives.
- [x] 0.3 Commit this change folder with the first scenario that passes, push, and open a draft pull request with `--base jk`. Commit and push after every scenario that passes.

## 1. Driver (decision 4)

- [x] 1.1 In `packages/pi-sdk-driver/test/message-ids.test.mts`, write "a queue change after pi took the message does not send it again". Use a `turn_start` extension hook that reaches the test through `globalThis`, as the other tests in the file do. It fails today because the model gets a third request with "EDITED". The second session fails without the refusal, because "extra" is queued.
- [x] 1.2 Add `compat/pi-agent-queue.ts`, change `forgetDeliveredQueuedMessages` and `reconcileQueuedMessagesForStartedUserMessage`, and add `record.taken`.
- [x] 1.3 Add `QUEUED_MESSAGE_GONE_ERROR` and the option `editedMessageId` to `packages/session-driver` and to every `replaceQueuedMessages` between the app and the driver (`pi-sdk-driver.ts`, `runtime-driver.ts`).
- [x] 1.4 Run the scenario command and all driver tests.

## 2. Queue and transcript change together (decisions 1, 2 and 3)

- [x] 2.1 In `apps/desktop/tests/unit/phone-queue.spec.ts`, write "a message delivered while the transcript loads is not sent to the phone as queued". The fake host's transcript read removes the message from the queue and adds its row before it answers. It fails today because the snapshot has the message in both.
- [x] 2.2 Change `refresh()` in `phone-view.ts`.
- [x] 2.3 In `apps/desktop/tests/core/remote-api.spec.ts`, write "a queued message with an image leaves the queue when it is delivered". Use `launchPhoneApp` with a held reply, `startInteractivePhone` and `pasteTinyPng`. Wrap `webContents.send` in main to record the full pushes of state and transcript, apply each to the state before it, and check both lists after each push. Do the same with `phone.received`. It fails today in both.
- [x] 2.4 Add the `queuedMessageStarted` case in `app-store.ts`, and `flushDelivered()`.
- [x] 2.5 Run both scenario commands, `apps/desktop/tests/unit/phone-view.spec.ts`, `apps/desktop/tests/unit/window-owner-pushes.spec.ts` and `apps/desktop/tests/core/delta-state-pushes.spec.ts`.

## 3. TASK-299

- [x] 3.1 In `apps/desktop/tests/unit/message-ids.spec.ts`, write "removing one message while another is queued keeps the other". The fake driver's `replaceQueuedMessages` answers after 5 ms. It passes on the current code. To see it fail, change `previous.then(run, run)` in `serializeQueueWrite` to `run()`, run the test, and change it back. Write the result in the pull request.

## 4. The overtaken edit (decisions 5, 6 and 7)

- [x] 4.1 Write `apps/desktop/tests/unit/overtaken-edit.spec.ts` with "an overtaken edit gives the drafts and attachments back". Use a store that handles real session events, so the test emits `queuedMessageStarted`. In the third conversation send the edit with `deliverAs: "steer"`. It fails today because the earlier draft is lost.
- [x] 4.2 Change the edit state, the ended map, `overtakeEdit`, `updateComposerDraft`, `submitComposer`, `sendComposerSubmit` and `replaceQueuedMessageText`. Add `keepLateEdit`.
- [x] 4.3 In `apps/desktop/tests/core/queued-messages.spec.ts`, write "text typed just before the delivery stays in the composer".
- [x] 4.4 Add `overtakenQueuedEdit` to the state, `editedMessageId` to the two IPC calls and their validation, and the merge to the shared core (`crates/pi-client-core/src/drafts.rs`, bound by `pi-client-wasm`), with Rust unit tests. The hooks only pass the values through.
- [x] 4.5 In `apps/desktop/tests/unit/phone-queue.spec.ts`, write "a phone edit of a delivered message is refused" with `queueConversation` and `handlePhoneCommand`. The host's `editQueued` calls the real `replaceQueuedMessageText`. The fake driver throws only when `editedMessageId` names "one". It fails without the fix because `replaceQueuedMessageText` does not pass the id, the driver accepts the change and the phone gets `ok` true.
- [x] 4.6 Run the three scenario commands, `composer-submit-recovery.spec.ts`, `composer-draft-snapshot.spec.ts`, `message-ids.spec.ts` and the whole `queued-messages.spec.ts`.

## 5. The Done card (decision 8)

- [x] 5.1 In `apps/desktop/tests/core/archive-finished-task.spec.ts`, write "a message queued before done is handled first". Reuse the repository, the fake `gh` and the state file of `doneAndArchiveWithHeldReply`; move them to a helper function in the file. It fails today because the card shows at once. Wait until the thread is running before the test queues the two messages.
- [x] 5.2 In `plugins/lifecycle/test/lead-decisions.test.ts`, write "a queued message holds back the lead's own Done decision". Add `queued` to the policy answer of `test/support/harness.ts`. For the second task, set it from the `exec` wrapper when `gh` runs. It fails today because the task goes to done.
- [x] 5.3 Add `queued` to `decisionPolicyOf`, `DecisionPolicy` and `Policy`, and the two checks to `set_stage`.
- [x] 5.4 Run both scenario commands, the whole `archive-finished-task.spec.ts` and the lifecycle plugin's tests.

## 6. Finish

- [x] 6.1 Run `pnpm --dir apps/desktop run typecheck`, the lint command of the repository, and every `Verified by` command of this change.

## 7. Review fix round 1

Write each test first and see it fail.

- [x] 7.1 In `packages/pi-sdk-driver/test/message-ids.test.mts`, write "a message pi took but did not start is sent once". Replace `agent.prepareNextTurnWithContext` with a function that makes the queue change and throws once. It fails today because the first two sessions never send "waiting".
- [x] 7.2 Fix finding 1 in `session-supervisor.ts` and `compat/pi-message-id.ts`. Add `taken: []` to the fake records of `cancelled-run`, `session-update-events` and `limit-provider-tag`.
- [x] 7.3 In `packages/pi-sdk-driver/test/queue-after-settle.test.mts`, write "a queued shell command announces its start": after "first", queue "!echo hi" and "Again.", and expect both in `started()` in this order. It fails today because only "Again." is announced. Then emit the event in `sendShellCommand`.
- [x] 7.4 In `apps/desktop/tests/unit/overtaken-edit.spec.ts`, add the fifth, sixth and seventh conversation of the scenario. The sixth and seventh fail today. The fifth passes today, because main already trims; its failing test is the Rust one in 7.6. Then fix findings 3 and 4 in `app-store-composer.ts` and `app-store-timeline.ts`.
- [x] 7.5 In the same file, write "after Stop, Enter sends the text of the open edit". It fails today because the driver gets no message. Then delete the ended edit in `cancelCurrentRun`.
- [x] 7.6 In `crates/pi-client-core/src/drafts.rs`, write `a_cancelled_edit_is_not_on_the_next_send` and correct the three tests named in `design.md`. The cancel test, the switch test and the unchanged-text test fail today. Then fix finding 2, the cancel note and finding 5.
- [x] 7.7 On a scratch copy, remove the code behind each of the three corrected tests, one at a time, and see its test fail. Write the result in the pull request.
- [x] 7.8 Run the core's tests, all driver tests, all desktop unit tests, the typecheck, the lint command and every `Verified by` command of this change.

## 8. Review fix round 2

Write each test first and see it fail.

- [x] 8.1 In `packages/pi-sdk-driver/test/message-ids.test.mts`, let the sessions of "a message pi took but did not start is sent once" make more than one queue change. Add a refused change without the message (sent once) and a change that keeps it, then one that removes it (not sent). Both fail today.
- [x] 8.2 Change `session-supervisor.ts` to the rule in `design.md`: `taken` is a list of messages, the queue keeps them, and `returnUnannounced` and `wanted` go away. Add `taken: []` to the fake records of `archive-session-if-idle` and `archived-send-guard`.
- [ ] 8.3 In `apps/desktop/tests/unit/overtaken-edit.spec.ts`, after the sixth conversation of "an overtaken edit gives the drafts and attachments back", move the delivery over steps 0 to 8 around a late `/name New Title`. Expect no rename and "/name New Title", a blank line and "earlier", or the rename and "earlier". Add a delivery during the rename that succeeds, and one that fails. All fail today.
- [ ] 8.4 In the same file, write "after a delivery and Stop, a late Enter sends nothing". It fails today because "changed" is sent.
- [ ] 8.5 Change `app-store-composer.ts`: `lateEdit` and `handBack`, `editedMessageId` in `runComposerCommand` and `finishComposerCommand`, the failed command, and `cancelCurrentRun`.
- [ ] 8.6 Run all driver tests, all desktop unit tests, the typecheck, the lint command and every `Verified by` command of this change.
