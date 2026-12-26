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
