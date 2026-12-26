## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the names, texts and file paths. Use them as written.
- [ ] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Plugin: announce the merge (Decisions 1 to 4)

- [ ] 1.1 In `plugins/lifecycle/test/lifecycle-done-approval.test.ts`, write `a lead-decided merge puts its merge line in the first Done card`, `a workflow merge sends one merge notice` and `a merge the user approved is not announced` from their scenarios in `specs/desktop-notifications/spec.md`. Use `setUp`, its `emitted` list (filter by channel `pi-gui:merge-notice`), `selects` (title and `opts`), `setGh`, `answerDone` and `fire("agent_settled")`. For the lead case, write `{ stage: "monitor", taskName: "ship it", mergeApproval: { pr: 21, archive: false, by: "lead" } }` with `writeState` after `setUp`. For the restart, use `secondLead()` and its `call`. For the workflow case, use the flags, reply and review log of `a workflow lead's automatic merge approves Done and its other endings ask for Mark done`. For the merge card case, answer the merge card with `selects[0].answer("Merge, keep open")`. See the tests fail.
- [ ] 1.2 In `plugins/lifecycle/test/lead-decisions.test.ts`, make the fake `events.emit` of `monitor` push every `{ channel, data }` into a new `emitted` list it returns. Write `a lead-decided merge with Done on Lead decides sends one merge notice`, with `monitor({ decisions: { values: { merge: "lead", done: "lead" } } })`, `t.settle()`, `t.merged()` and `t.call("set_stage", ...)`. Take the `lead_decisions.done` entry from `on Lead decides a tool takes the lead's decision, shows no card and posts a decision entry`. See it fail.
- [ ] 1.3 Add `mergeNoticeSent?: number` to `TaskState` and its parse line in `readState` (`plugins/lifecycle/src/state.ts`), like `autoMergeSent`.
- [ ] 1.4 Create `plugins/lifecycle/src/merge-notice.ts` with `mergeLine` (Decision 4).
- [ ] 1.5 In `plugins/lifecycle/extensions/lifecycle.ts`, add `MERGE_NOTICE_EVENT` and implement Decisions 1 to 3 in the `if (target === "done")` block of `set_stage`.
- [ ] 1.6 Run the four plugin `Verified by` commands, then `node --test plugins/lifecycle/test/lifecycle-done-approval.test.ts plugins/lifecycle/test/lead-decisions.test.ts plugins/lifecycle/test/state.test.ts`. Commit and push.

## 2. Desktop: marker, bus, bridge and notifier (Decisions 5 to 7)

- [ ] 2.1 In `apps/desktop/tests/unit/runtime-bridges.spec.ts`, write `a merge notice event reaches main for the thread that sent it`. Load `createOrchestrationRuntimeExtension(createRuntimeOrchestrationBridge(link.callMain, link.notifyMain))` on a fake `pi` with a shared bus, as `threadWithOrchestration` in `archive-task-request.spec.ts` does, with `link = channel(createOrchestrationHostHandlers(recordingBridge))`. Fire `session_start` with `threadContext("/work/project", "session-7")`. Add `mergeNotice` to the recording bridge of `every orchestration and scheduled-task call reaches main's handler for the calling thread` too, so its type checks. See the new test fail.
- [ ] 2.2 In `apps/desktop/tests/unit/thread-notifier.spec.ts`, write `a merge notice and a marked Done card reach the Mac and the phone the same way`, with the recording sinks the file already uses and a state that titles L "ship it". See it fail.
- [ ] 2.3 Implement Decision 5 in `packages/session-driver/src/types.ts`, `packages/pi-sdk-driver/src/session-supervisor.ts` and `apps/desktop/electron/platform/thread-notifier.ts`.
- [ ] 2.4 Implement Decision 6 in `apps/desktop/electron/orchestration/orchestration-runtime.ts` and `apps/desktop/electron/runtime/runtime-bridges.ts`.
- [ ] 2.5 Implement Decision 7 in `apps/desktop/electron/platform/thread-notifier.ts`, and wire `mergeNotice` and `threadNotifier` in `apps/desktop/electron/main.ts`. Update every other `OrchestrationRuntimeBridge` object that `pnpm --filter @pi-gui/desktop exec tsc --noEmit` reports.
- [ ] 2.6 Run both desktop `Verified by` commands, the whole `thread-notifier.spec.ts`, `runtime-bridges.spec.ts` and `archive-task-request.spec.ts`, and the check of "The notification manager knows no roles or stages" in `openspec/specs/desktop-notifications/spec.md`. Commit and push.

## 3. Finish

- [ ] 3.1 Run the `Verified by` command of every scenario in this change and the baseline checks in `docs/ci-baseline.md`. Fix what this change broke.
- [ ] 3.2 Review the diff for unused code and duplicate paths. Commit and push.
