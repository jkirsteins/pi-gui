## 1. Lifecycle plugin

- [ ] 1.1 Readiness: drop the `BEHIND` rule in `isMergeReady`, add `checksOf` to `src/merge-ready.ts`, and return `url` and `base` from `refreshMergeReady` (add `url,baseRefName` to its `--json` list). Update `test/merge-ready.test.ts` "pull request readiness".
- [ ] 1.2 Merge card: a Merge option records the approval, emits `pi-gui:merge-queue-join` and sends the `merge-queued` message (turn only with a note); "Merge and archive" no longer emits `pi-gui:archive-task-pending` at the card. Update the scenarios in `test/lifecycle-merge-card.test.ts` and `test/lifecycle-done-approval.test.ts`.
- [ ] 1.3 `settleMonitor`: nothing while an approval stands; a workflow lead joins with no turn; remove `autoMergeSent` from the code and the state decoder. Update `test/lifecycle-merge-card.test.ts` (workflow scenario and "a queued approval shows nothing more, and leaving monitor clears it") and `test/lifecycle-merge-check.test.ts`.
- [x] 1.3a Lead decides: a lead-decided merge joins the queue with `merge-queued` (no turn), its approval stands, and a user's card answer replaces it. Tests in `test/lead-decisions.test.ts`: "on Lead decides for merge a safe pull request is merged without the merge card" (also assert one `pi-gui:merge-queue-join` with `pr` 21, none with an open blocking finding, and the Done card title), "a lead's merge approval stands in the merge queue while the pull request is not ready" (also assert one join), "a user's merge card answer replaces a saved lead approval" (also assert two joins).
- [ ] 1.4 `set_stage` out of monitor (not to done) deletes `mergeApproval`.
- [ ] 1.5 New tool `join_merge_queue` and command `lifecycle-merge-queue-left` (`removed` and `off <reason>` only; an eject never touches the approval), with `test/lifecycle-merge-queue.test.ts`.
- [ ] 1.6 Prompts: `lead.md` Merge section, `workflow-lead.md`, `babysitter.md` step 3 and step 6. Update and add the tests in `test/prompts.test.ts` and `test/workflow-lead.test.ts`.

## 2. Merge queue owner in main

- [ ] 2.1 `apps/desktop/contracts/merge-queue.ts`: records, views, lane id and label, step texts, `mergeQueueViews`, `mergeStatusText`. Add `mergeQueue` to `DesktopAppState`, and `mergeStatus` to the lead's row in `buildThreadSidebarModel`. Test `apps/desktop/tests/unit/merge-queue-status.spec.ts`.
- [ ] 2.2 `apps/desktop/electron/merge-queue/merge-queue-store.ts`: read and write `merge-queue.json` with a strict decoder.
- [ ] 2.3 `apps/desktop/electron/merge-queue/merge-queue-owner.ts`: join, passes, steps, rerun, ejects to fixing, rejoin, time limits, pause, resume, leave, messages and the leave command, with a host and an injected command runner and clock. Write `apps/desktop/tests/unit/merge-queue.spec.ts` first, one test per scenario of the `merge-queue` spec that names it.
- [ ] 2.4 Wiring: the bus event in `orchestration-runtime.ts` and `runtime-bridges.ts`, `DesktopAppStore.joinMergeQueue`, `leaveMergeQueue`, `resumeMergeLane`, the 30-second timer, the start pass, and IPC through `contracts/ipc.ts`, `preload.ts` and `register-desktop-ipc.ts`.
- [ ] 2.5 Eject notice: `mergeQueueEjected` in `ThreadNotifier`, with the test in `apps/desktop/tests/unit/thread-notifier.spec.ts`.

## 3. Desktop UI

- [ ] 3.1 Thread status `apps/desktop/src/features/merge-queue/merge-queue-status.tsx` above the composer, and the row's merge status line in `sidebar.tsx`.
- [ ] 3.2 Sidebar section `apps/desktop/src/features/merge-queue/merge-queue-section.tsx` in `sidebar.tsx`, in both groupings.
- [ ] 3.3 E2E `apps/desktop/tests/core/merge-queue.spec.ts` (two scenarios) with a fake `gh` on `PATH`; update `apps/desktop/tests/core/merge-card.spec.ts` and `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` (the new Merge scenario; remove the old "merge and archive from the sidebar removes the row at once" test; keep "a failed archive after merge and archive shows the failure in the row" passing).
- [ ] 3.4 Run the desktop verification skill's checks for the touched flows on the real Electron surface.

## 4. Phone

- [ ] 4.1 `crates/pi-remote-protocol`: `MergeLane`, `MergeEntry`, `MergeActivity`, `ThreadSummary.merge_status`, `ThreadAction::LeaveMergeQueue`, `Message::ResumeMergeLane`, `MERGE_QUEUE_SINCE_VERSION = 14` (max supported 14), generated TypeScript and Swift types, README. Test `tests/merge_queue.rs`.
- [ ] 4.2 Desktop: `apps/desktop/electron/remote/phone-merge-queue.ts` projection, `merge_status` in `phone-projection.ts`, and the two commands in `phone-commands.ts`. Test `apps/desktop/tests/unit/phone-merge-queue.spec.ts`.
- [ ] 4.3 `crates/pi-remote-core`: view fields (including `ThreadRow.merge_status`), events and gates. Test `tests/merge_queue.rs`. No demo data, and no `mirror.rs` exception that lists workflow subtask leads because of `merge_status`; remove the demo merge queue data and that exception added earlier.
- [ ] 4.4 iOS: the section, the row's approved line and the thread status. Remove `apps/ios/PiUITests/DemoTests+MergeQueue.swift`. After PR #264 is merged into `jk` and `jk` is merged into this branch: write `PiUITests/DesktopE2ETests+MergeQueue.swift` (`testShowsMergeQueueLeavesAndResumes`) and its desktop side in `apps/desktop/tests/production/ios-app.spec.ts`, as in design.md, decision 10.

## 5. Close

- [ ] 5.1 Run every scenario's "Verified by" command and the repository baseline checks.

## Review fix round 1

Findings from `.pi-gui/bundled-plugins/lifecycle/review-log.md` on PR #261 at 18862e56e. All ten are accepted. Tests named below go in the named files; a test named after a scenario is that scenario's test and changes with it. Commit the designer's spec and design edits of this round with the first fix.

- [ ] R1.1 (finding 1, rule 1: `node /tmp/pi-pr261-owner-repro.mjs leave-race` and `stage-race` exit 1) Stale head after an await. In `apps/desktop/electron/merge-queue/merge-queue-owner.ts`:
  - Replace `MergeQueueHost.stageOf(path)` with `taskOf(path): { readonly stage?: string; readonly approvedPr?: number }`. In `app-store.ts` (line 1331) implement it as `const state = readState(path); return { stage: state?.stage, approvedPr: state?.mergeApproval?.pr }`.
  - Add a `leaving = new Set<string>()` of entry ids (see R1.5).
  - Add `function stillQueued(id: string, step: MergeQueueStep): MergeQueueEntryRecord | undefined`. It returns `find(id)` only when the entry exists, its step is `step`, its id is not in `leaving`, `host.isArchived` and `host.isArchiving` are false for its ref, and `host.taskOf(entry.path)` has `stage === "monitor"` and `approvedPr === entry.pr`.
  - In `stepHead`, call `stillQueued(id, entry.step)` right after the `baseTipOf`/`holdsTip` awaits and right after the rerun loop's awaits. When it returns undefined, return `"stayed"` and change and send nothing. `toUpdating`, `ejectAt` and the merging branch use the entry that `stillQueued` returned.
  - Update the fake hosts in the existing unit tests so `taskOf` returns stage monitor and the entry's PR as `approvedPr`, unless a test changes them.
  - Regression test in `apps/desktop/tests/unit/merge-queue.spec.ts`: `"a leave or a stage change during a pass sends no go-ahead"`. It ports both modes of the repro: the fake `compare` call is held, then `leave(ref)` runs (first case) or the stage changes to review (second case), then the compare is released. Assert that no delivered text contains `--match-head-commit`. It fails before the fix with `["leave command","merge go-ahead"]` and `["merge go-ahead"]`.
- [ ] R1.2 (finding 2, rule 2) A retargeted pull request.
  - In `runPass`, add `baseRefName` to the `gh pr view` `--json` list, and add `base?: string` to `PrInfo` in `parsePr`.
  - After the MERGED/CLOSED checks: when `info.base` is set and differs from `entry.base`, move the entry. It becomes `{ ...rest, base: info.base, step: "waiting", stepSince: iso(), green: info.ready }` without `fix`, `testedHead`, `testedBase`, `rerunHead` or `rerunJobs`, placed at the end of `entries`. Call `setLane(repository, info.base, {})` so the new lane exists. No message, no command.
  - In `mergeMessage`, insert a step before the `git ls-remote` step: ``Run `gh pr view <n> --json baseRefName --jq .baseRefName`. If it does not print <base>, do not merge; pi-gui sends you the next step.`` Renumber the steps.
  - Regression test in `merge-queue.spec.ts`: `"a retargeted pull request moves to the back of its new base's lane"`. Lanes jk [A head at merging, B waiting green] and main [C waiting green]; the fake reports A's `baseRefName` "main"; one pass. Then A is waiting at position 2 of 2 in the main lane after C, B is the head of jk, and A's lead got no message. It fails before the fix because A stays in jk at merging.
- [ ] R1.3 (finding 3, rule 2) "Not yet" on the card that replaces a lead approval. With R1.1's `stillQueued` and the new way out in the modified scenario "Each way out removes the task and the lane goes on" (G), the pass drops a task whose task state has no approval for its PR. In `runPass`, after the MERGED/CLOSED checks (R1.9), drop the entry when `host.taskOf(entry.path).approvedPr !== entry.pr`, with no command. No plugin change is needed. Test: the modified scenario, in `merge-queue.spec.ts` "each way out removes the task and the lane goes on" (G loses its approval).
- [ ] R1.4 (finding 4, rule 2) Leave queue must stop the automatic re-approval.
  - `plugins/lifecycle/src/state.ts`: add `mergeDeclined?: number` to `TaskState` and its decoder (a positive integer, else dropped).
  - In `lifecycle.ts`, the `lifecycle-merge-queue-left` handler writes `mergeDeclined: approval.pr` for `removed`, but not for `off`.
  - `joinMergeQueue` removes `mergeDeclined` from the state it writes. So a merge card answer or `join_merge_queue` clears it.
  - In `settleMonitor`, the workflow branch and the Lead decides branch run only when `latest.mergeDeclined !== number`. When the Lead decides branch is skipped for that reason and `ctx.hasUI` and no card is open, call `offerMerge` as the card branch does. A workflow lead gets nothing.
  - Add to the `removed` message content: ` If the user tells you to merge it again, call join_merge_queue.`
  - Test: the modified scenario "Leaving the queue clears the approval, tells the lead, and the card comes back", in `plugins/lifecycle/test/lifecycle-merge-queue.test.ts` (third and fourth worktree). It fails before the fix because the workflow lead re-joins on the next settle.
- [ ] R1.5 (finding 5, rule 2) Leave when the lead command fails. Rewrite `leave(ref)`:
  - Find the entry, add its id to `leaving`, and call `host.runCommand(ref, "/lifecycle-merge-queue-left removed")` directly, not through `sendCommand`.
  - On rejection: delete the id from `leaving`, publish the views, and return `{ ok: false, reason: "Could not tell the lead to stop: <error message>. The task stays in the merge queue; try Leave queue again." }`.
  - On success: delete the id from `leaving`, `drop(entry.id)`, `await commit()`, and return `{ ok: true }`.
  - `runLane` skips entries in `leaving` when it picks a head, and `views()` still lists them.
  - Regression test in `merge-queue.spec.ts`: `"a leave whose lead command fails keeps the task queued and reports the error"`. A fake `runCommand` rejects with "runtime gone". `leave` resolves `{ ok: false }` with a reason that contains "runtime gone", and the entry is still in the views and in the saved file. It fails before the fix because the entry is gone and the result is ok.
- [ ] R1.6 (finding 6, rule 2) A failed save.
  - `commit()` returns `Promise<boolean>`: true when `host.save` resolved, false after it logs a rejection.
  - In `join`: when `commit()` returns false, drop the new entry, publish, and run `sendCommand(ref, "/lifecycle-merge-queue-left off The merge queue could not save merge-queue.json in the app's data folder.")`. That clears the approval, so no hidden approval outlives a lost join.
  - In `resume`: when `commit()` returns false, restore the lane's `pausedAt` and `ejectsInRow`, publish, and return `{ ok: false, reason: "The merge queue could not save merge-queue.json; the lane stays paused." }`.
  - A pass and a leave only log. After a restart, R1.3's approval check drops a left task, and every other step is read again from GitHub.
  - Regression test in `merge-queue.spec.ts`: `"a join or a resume whose save fails is turned away"`. A fake `save` rejects. After a join, the views have no entry and the lead got `/lifecycle-merge-queue-left off` with "could not save". After a resume of a paused lane, the result is not ok and the lane is still paused. It fails before the fix because the join shows queued.
- [ ] R1.7 (finding 7, rule 1: `node /tmp/pi-pr261-owner-repro.mjs rerun-refused` exits 1) A refused rerun. In the failed branch of `stepHead`, when any `gh run rerun` call rejects, eject at once: `ejectAt("ci", \`CI failed on ${short}: ${names} (re-run refused: ${firstLine(error)})\`)`. `firstLine` is the first line of the error message. Test: the modified scenario "Failed checks are re-run once, then the head is ejected to fixing and the next task starts" (lane E), in `merge-queue.spec.ts`. It fails before the fix because E stays at checks and reruns every pass.
- [ ] R1.8 (finding 8, rule 1: `node /tmp/pi-pr261-owner-repro.mjs stale-check` exits 1) A stale failed rollup after a rerun.
  - In `plugins/lifecycle/src/merge-ready.ts`, `checksOf` adds `url?: string` (the CheckRun's `detailsUrl`) to each failed item.
  - Add `rerunJobs?: readonly string[]` to `MergeQueueEntryRecord` in `contracts/merge-queue.ts`, and an optional string-array check for it in the decoder in `merge-queue-store.ts`.
  - When the rerun succeeds, patch `{ rerunHead: head, rerunJobs: failed.flatMap((c) => c.url ? [c.url] : []), stepSince: iso() }`. `toChecks` and `toUpdating` clear `rerunJobs`.
  - In the failed branch, when `entry.rerunHead === head` and every failed check has a `url` in `entry.rerunJobs`, treat the outcome as pending: apply `CHECKS_LIMIT` and otherwise return `"stayed"`. GitHub gives re-run jobs new job ids (checked on vercel/next.js run 51866299498: job "setup" was 160352728207 in attempt 1 and 160389139359 in attempt 2).
  - Test: the modified scenario (A's second pass with the same failed job, then a new failed job `job/2`). It fails before the fix because A is ejected on the second pass.
- [ ] R1.9 (finding 9, rule 2) A merged head that reached Done before the poll. In `runPass`, fetch `gh pr view` for every entry first. Decide MERGED (reset `ejectsInRow` to 0 when the entry was at updating, checks or merging) and CLOSED before the archived, stage and approval checks. The membership checks run after that, also when `gh` failed. Test: the modified scenario "Each way out removes the task and the lane goes on" (H: merged, task at done, tools lane eject count back to 0). It fails before the fix because the count stays 2.
- [ ] R1.10 (finding 10, rule 2 and the `desktop-remote-api` requirement "Every message to the phone fits the plaintext limit")
  - In `apps/desktop/electron/remote/phone-merge-queue.ts`, add `MERGE_QUEUE_BUDGET_BYTES = 16384`. When projecting, cut each entry's title to 120 characters, then add entries lane by lane, in order, while the JSON of the lanes stays at most 16384 bytes. A lane whose entries were all cut is still listed with no entries.
  - In `phone-projection.ts` `snapshotMessages`, build the snapshot with `merge_queue`. When it is over `MAX_PLAINTEXT_BYTES`, build it without `merge_queue` and push a follow-up `shell({ merge_queue: lanes })` through `followUp`, as the intent and the board do.
  - Test: the modified scenario "The phone view sends the merge queue and each change to it" (second phone), in `apps/desktop/tests/unit/phone-merge-queue.spec.ts`. It fails before the fix because the snapshot is over 65519 bytes.
- [ ] R1.11 Run every scenario's "Verified by" command of `merge-queue`, `task-stages`, `epic-workflow`, `lead-decisions` and `desktop-remote-api`, and the new regression tests.

## Review fix round 2

Findings from `.pi-gui/bundled-plugins/lifecycle/review-log.md` (second review pass). Both are accepted. Commit the designer's spec and design edits of this round with the first fix.

- [ ] R2.1 (finding "runLane drops entries in leaving", rule 1: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON /tmp/pi-pr261-round1-repro.mjs leave-failed` exits 1 with heads `["s21","s22"]`) A leaving head must keep its lane. In `runLane` in `apps/desktop/electron/merge-queue/merge-queue-owner.ts`:
  - Build `members` from `inLane()` without the `leaving` filter.
  - Pick `active = members.find((entry) => ["updating", "checks", "merging"].includes(entry.step))`. When `active` is set and `leaving.has(active.id)`, return without stepping. When `active` is set and not leaving, step it.
  - When there is no `active`, pick the first `waiting` entry with `green !== false` that is not in `leaving`. A waiting entry that is being left is skipped, because it is not yet the head and got no go-ahead.
  - Regression test in `apps/desktop/tests/unit/merge-queue.spec.ts`: `"a head that is being left keeps its lane until the leave ends"`. Lane [s21 at merging, s22 waiting green]; a fake `runCommand` stays pending. Start `leave(s21)`, then run two `tick()` calls to completion. While pending: the views have exactly one head (s21), s22 is waiting, and no message was delivered. Then reject the command. `leave` resolves `{ ok: false }`, the views still have exactly one head, s21, and s22's lead got no message. It fails before the fix with two heads and a go-ahead to s22.
- [ ] R2.2 (finding "the off branch does not set mergeDeclined", rule 2: queue off or a refused join, each settle joins again, an unbounded turn loop) In the `lifecycle-merge-queue-left` handler in `plugins/lifecycle/extensions/lifecycle.ts`, write `{ ...rest, mergeDeclined: approval.pr }` for both `off` and `removed` (replace the `kind === "off" ? rest : ...` choice). The `off` message keeps starting one turn. After it, the workflow and Lead decides branches of `settleMonitor` are skipped for that PR, so there is no new join. A lead that offers the merge card waits for the user. Test: the modified scenario "Leaving the queue clears the approval, tells the lead, and the card comes back" (new fifth worktree), in `plugins/lifecycle/test/lifecycle-merge-queue.test.ts`. It fails before the fix because the workflow lead joins again on the next settle.
- [ ] R2.3 (the NOTE at review-log line 22, covered by the same change of serialization) Run `join` and `resume` through the pass chain. Add `function serialize<T>(work: () => Promise<T>): Promise<T>` that chains `work` after `chain`, as `tick` does, and updates `chain`. Wrap the bodies of `join` and `resume` in it. `leave` stays outside the chain (R2.1). Regression test in `merge-queue.spec.ts`: `"a pass does not act on a join or a resume before its save ends"`. Port the repro's `join-save` and `resume-save` modes, but do not await the ticks before rejecting the pending save: start the action and two `tick()` calls, reject the save, then await everything. No message was delivered in either mode. It fails before the fix because a merge go-ahead is sent.
- [ ] R2.4 Run the "Verified by" commands of `merge-queue` and `task-stages`, the round 1 and round 2 regression tests, and `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON /tmp/pi-pr261-round1-repro.mjs leave-failed` (it must exit 0).
