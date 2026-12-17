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

## Review fix round 1 (redesign)

E2E commands use the core/background env of the scenarios' `Verified by` lines. No `Verified by` command changes. Two scenario texts change (RF1.1); commit the spec, design and tasks edits under `openspec/changes/sidebar-quick-answers-in-row/` with the fixes.

- [ ] RF1.1 (rule 3: the Review bar covers progress that lasts through the lead's turn. The scripted lead answers the `set_stage` tool result at once, so a waiter that settles when the "[Merged]" title arrives mid-run is not caught. The reviewer's mutation in `AppStore`, `case "sessionUpdated"`: call `noteQuickAnswerStatus(event.sessionRef, "idle")` when `event.snapshot.status === "running" && event.snapshot.title.startsWith("[Merged]")`; `/tmp/pi-review-147-redesign.SC48Qf/mutations.log`, `early-settle-held-tail.log`. The Merge and archive test has the same gap: in my spike the unchanged test passed under this mutation too, because main got the archive request before it processed the queued running updates.) Hold the lead's last reply after `set_stage` and check the row while the lead is still running. In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`:
  - `providerSource`: add a branch before the final `else { finish(); }`: `else if (last?.role === "toolResult" && last.toolName === "set_stage") { const waitFinal = () => (existsSync(${JSON.stringify(releasePath)} + ".final") ? finish() : setTimeout(waitFinal, 50)); waitFinal(); }`. Update the provider's comment.
  - `launchLead`: add `const releaseFinalReply = () => writeFile(\`${releasePath}.final\`, "");` and return it.
  - Add the helpers `statusOf(window, sessionId)` (the session's `status` from `getDesktopState`) and `expectLeadTurnHeldAfterDone(window, sessionId, modelInputs)`: `await expect.poll(async () => (await modelInputs()).at(-1)?.role).toBe("toolResult");` then `expect(await statusOf(window, sessionId)).toBe("running");`.
  - Test "merge from the sidebar sends merge-approved and closes the card": after `releaseReply()`, the stage poll and the "Merged" badge check, add `await expectLeadTurnHeldAfterDone(window, lead.sessionId, modelInputs);`, `await expectHeldAnswer(groupInRow, "Merge, keep open", \`${MERGE_QUESTION} Merging...\`, "Merging...");`, `await releaseFinalReply();`, `await expect.poll(() => statusOf(window, lead.sessionId)).not.toBe("running");`, before the existing `await expect(groupInRow).toHaveCount(0);`.
  - Test "merge and archive from the sidebar shows progress until the row leaves the list": after `releaseReply()`, add `await expect.poll(async () => (await readTaskState()).stage).toBe("done");`, `await expectLeadTurnHeldAfterDone(window, lead.sessionId, modelInputs);`, `await expectHeldAnswer(groupInRow, "Merge and archive", heldName, "Merging and archiving...");`, `await releaseFinalReply();`, before the existing `taskArchiveHeld` poll. The rest stays.
  - Test "a failed archive after merge and archive shows the failure in the row": add `await releaseFinalReply();` right after `await releaseReply();`.
  - The scenarios "Merge from the sidebar sends merge-approved and closes the card" and "Merge and archive from the sidebar shows progress until the row leaves the list" in `specs/sidebar-quick-answers/spec.md` already name the held last reply and the new checks (this round's spec edit).
  - Prove it: in a scratch edit, apply the reviewer's early-settle mutation above to `apps/desktop/electron/application/app-store.ts` and run the e2e command with `-g 'merge from the sidebar sends|merge and archive from the sidebar|not yet from the sidebar' --max-failures=0`. Expected: "merge from the sidebar sends merge-approved and closes the card" and "merge and archive from the sidebar shows progress until the row leaves the list" fail at `toHaveAccessibleName` inside `expectHeldAnswer` (expected "... Merging..." / "... Merging and archiving..."); "not yet from the sidebar shows its answer until the card closes" passes (it has no waiter). Revert, and all three pass.

- [ ] RF1.2 (rule 3: the scenarios and the Review bar require all three options kept and disabled while pending. `expectHeldAnswer` loops over whatever buttons it finds, so dropping an unchosen option passes. The reviewer's mutation in `apps/desktop/src/features/threads/sidebar.tsx`, `QuickAnswer`: `dialog.options.filter((option) => answering?.option !== "Not yet" || option !== "Merge, keep open").map(...)`; `/tmp/pi-review-147-redesign.SC48Qf/mutations.log`.) In `sidebar-quick-answers.spec.ts`:
  - Add `const MERGE_OPTIONS = ["Merge and archive", "Merge, keep open", "Not yet"];` next to `MERGE_QUESTION`.
  - In `expectHeldAnswer`, replace `for (const button of await group.getByRole("button").all()) await expect(button).toBeDisabled();` with `await expect(group.getByRole("button")).toHaveText(MERGE_OPTIONS);` and `for (const option of MERGE_OPTIONS) await expect(group.getByRole("button", { name: option, exact: true })).toBeDisabled();`.
  - Prove it: in a scratch edit, apply the reviewer's filter mutation and run the e2e command with `-g 'not yet from the sidebar|merge from the sidebar sends' --max-failures=0`. Expected: "not yet from the sidebar shows its answer until the card closes" fails at `toHaveText` (one button missing); "merge from the sidebar sends merge-approved and closes the card" passes (the filter applies only to "Not yet"). Revert, and both pass.

- [ ] RF1.3 Commit RF1.1 and RF1.2 with the spec, design and tasks edits, push, then run every test in `sidebar-quick-answers.spec.ts`, `openspec validate sidebar-quick-answers-in-row --strict` and `pnpm check`, and verify all pass.

Spike evidence (throwaway clone `/tmp/spike-351` at `dadafd29`, real Electron, both mutations switched by test-only flags): with RF1.1 and RF1.2 applied, the merge, Merge and archive, Not yet and failed-archive tests passed (4 passed). With the early-settle mutation, the merge and Merge and archive tests failed at the accessible name and Not yet passed. With the filter mutation, the Not yet test failed at `toHaveText`. With the early-settle mutation and the unchanged tests of `dadafd29`, both merge tests passed.

No finding was refuted.
