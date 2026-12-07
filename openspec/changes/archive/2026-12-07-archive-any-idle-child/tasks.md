## 1. Tests first

- [x] 1.1 In `apps/desktop/tests/unit/archive-child-threads.spec.ts`, let the fixture set each child's session status, last run outcome, queued composer messages and worker transcript, and let `archiveIdleSession` be replaced per test. Add the tests "a failed idle child is archived", "a stopped idle child is archived without stop_child_thread", "an incomplete idle child is archived", "a running child is refused", "a child with queued messages is refused", "a child that has not started is refused" and "a child that starts a turn before the write is refused" (its `archiveIdleSession` rejects with the driver's "The thread is running, waiting, or has queued messages; it was not archived." and the result lists the child as skipped with that reason). Verify the three "is archived" tests fail on the current code and the refusal tests pass
- [x] 1.2 In the same file add "the archive tool text says idle, not completed": build the tools with `createOrchestrationRuntimeTools` and a stub bridge (as in `apps/desktop/tests/unit/tool-input-validation.spec.ts`) and check the archive tool strings listed in the spec. Add "the stop tool says an idle child needs no stop before archiving": a `stop_child_thread` guideline still contains "only when a child's work must end now", one contains exactly "An idle child needs no stop before archive_child_threads.", and none contains "eligible". Verify both fail on the current code
- [x] 1.3 In `packages/pi-sdk-driver/test/archive-session-if-idle.test.mts`, remove "failed session" from the busy cases and add "idle archive takes a failed session with nothing in flight" and "idle archive takes a session whose newest reply a Stop marked". Verify both fail on the current code

## 2. Driver

- [x] 2.1 In `packages/pi-sdk-driver/src/session-supervisor.ts`, make `archiveSessionIfIdle(sessionRef)` take no `expect`, accept `record.status` `idle` or `failed`, keep every in-flight check, set `record.archivedAt` before the first await, then `persistSnapshot` and emit `sessionUpdated`; update `pi-sdk-driver.ts`
- [x] 2.2 Remove `failedStopMarkWrites`, `stopMarkWrites` and the wait on them; `markStoppedReply` keeps writing the mark and logging a failed write. Remove `archiveSessionUnlessStopped` from `packages/catalogs/src/storage.ts` and `packages/catalogs/src/node/json-catalog-store.ts`, and from the test fixture
- [x] 2.3 In `archive-session-if-idle.test.mts`, remove the tests that only covered the outcome option and stop-mark writes ("refuses when the run outcome changed", "refuses a completed reply the catalog marks as stopped", "refuses while a stopped-run mark write has failed", "waits for a stopped-run mark write in flight", "also waits for a Stop mark write queued while it waited"). In `pi-boundary-lifecycle.test.mts`, drop the `expect` argument; keep the `lastRunOutcome: "stopped"` asserts and the refusal while the stopped run still awaits pi's settle, and remove the asserts that a stopped session is refused at archive
- [x] 2.4 Run the three driver scenario commands from the spec and `pnpm --filter @pi-gui/catalogs test && pnpm --filter @pi-gui/pi-sdk-driver test`; verify all exit 0

## 3. App

- [x] 3.1 In `apps/desktop/electron/orchestration/app-store-orchestration.ts`, drop the failed / stopped / incomplete / not-completed refusals, rename `archiveFinishedChild` to `archiveIdleChild` and `unfinishedChildReason` to `busyChildReason`, call `store.archiveIdleSession(ref)` without `expect`, and remove `stoppedByParent` with its writes and its clearing in `handleChildSessionEvent`. Drop `expect` from the host interface, `app-store.ts` and `app-store-workspace.ts`
- [x] 3.2 Update the tool text in `apps/desktop/electron/orchestration/orchestration-runtime.ts` as in design D4
- [x] 3.3 Run every desktop unit scenario command from the spec; verify all exit 0

## 4. Electron surface

- [x] 4.1 Rename the test in `apps/desktop/tests/core/thread-hierarchy-archive.spec.ts` to "children nest under their parent; the archive tool archives idle own children of any outcome, keeping history and drafts" and change it to expect `child-0`, `child-1` and `child-3` archived and `child-2` and the parent skipped as not direct children; adjust the row counts, the archived list and the restore steps that follow
- [x] 4.2 Run its spec command and `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts`; verify both exit 0

## 5. Close

- [x] 5.1 Run every Verified-by command in `specs/child-thread-control/spec.md` verbatim and `pnpm check`; verify all exit 0
