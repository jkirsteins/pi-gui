## Context

`archive_child_threads` lets a parent thread archive its own direct children. Today the app side (`archiveFinishedChild` and `unfinishedChildReason` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`) accepts a child only when it is idle and its last run outcome is `completed`. A child the parent stopped with `stop_child_thread` is exempt from the outcome check through the in-memory set `stoppedByParent`, but the `failed` check runs before that exemption, so a failed child can never be archived by the tool.

The driver side (`archiveSessionIfIdle` in `packages/pi-sdk-driver/src/session-supervisor.ts`) makes the write atomic. It refuses when anything is in flight, and it also takes an optional `expect.lastRunOutcome`: it refuses when the outcome changed since the app checked, when a stopped-run mark write failed, and (through the catalog's `archiveSessionUnlessStopped`) when the catalog marks the newest reply as stopped.

The user decided that the tool archives any idle child: the last run outcome no longer matters.

## Goals / Non-Goals

**Goals:**

- A direct child that is idle (not running, no queued messages, has started its work) is archived whatever its last run outcome.
- Every in-flight refusal stays, at the app check and at the driver write.
- Tool text says "idle", not "completed", and no guideline claims a stop is needed or useless for archiving.

**Non-Goals:**

- Lifecycle role prompts, the one-thread-per-role rule, the sidebar Archive action.
- When a parent may archive: the "only after the user explicitly asks" guideline stays.
- The stopped-run marks themselves. They still feed `lastRunOutcome` for snapshots, child notices and the sidebar; only the archive path stops reading them.

## Findings (checked before writing this design)

1. **The driver refuses failed sessions today.** `archiveSessionIfIdle` throws when `record.status !== "idle"`. A failed run sets `record.status = "failed"` (`session-supervisor.ts` around line 1545 for a prompt that failed to start, and around line 3298 when a run settles as failed). The driver test `idle archive refuses failed session without a write or cancellation` in `packages/pi-sdk-driver/test/archive-session-if-idle.test.mts` asserts this. So dropping the app-side `failed` check alone is not enough: the driver guard must accept `failed` too. A `failed` record has nothing in flight; the other checks (`isRecordBusy`, `runAwaitingSettle`, queues, `sendsSettling`, `queueStepsPending`, `pendingMessageCount`, `startingQueuedMessage`, `pendingHostUiRequests`) still cover running and waiting work.
2. **Only the agent archive uses `archiveSessionIfIdle` and its outcome check.** `rg archiveSessionIfIdle` finds one production caller chain: `archiveFinishedChild` -> host `archiveIdleSession` (`app-store.ts`) -> `app-store-workspace.ts` -> `PiSdkDriver.archiveSessionIfIdle` -> `SessionSupervisor.archiveSessionIfIdle`. `archiveSessionUnlessStopped` (catalogs) has exactly one caller, that method. `failedStopMarkWrites` is read only there; `stopMarkWrites` is awaited only there (`markStoppedReply` writes both).
3. **`stoppedByParent` is read only for archive.** It is written by `stop_child_thread` (line ~773), read in `archiveFinishedChild` (~836) and `unfinishedChildReason` (~867), and cleared in `handleChildSessionEvent` (~1260) when the child runs again. Nothing else reads it, so it becomes dead code.
4. **The user's sidebar archive writes through `updateArchivedState`**, which sets `record.archivedAt`, then `persistSnapshot` and emits `sessionUpdated`. No outcome check there.
5. **"Not started" is an app-side status.** `toOrchestrationStatus` returns `queued` for an idle child whose transcript has no worker response; `failed` is checked before that, so a child whose first prompt failed reads `failed`, not `queued`.
6. **Test commands run in this worktree** (after `pnpm install --frozen-lockfile`):
   - `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "<name>"` ran the existing test and exited 0; with a `-g` that matches nothing it exited 1. Desktop unit tests import the TypeScript sources directly, no build needed.
   - `node --test --test-name-pattern "<name>" <file>` exits 0 and reports `pass 1` even when no test matches, because the file counts as one test. Running the file directly, `node --test-reporter=tap --test-name-pattern "<name>" test/archive-session-if-idle.test.mts`, reports `# pass 1` for one matching passing test and `# pass 0` for no match, so the driver commands pipe into `grep -x "# pass 1"`. The test imports `../dist`, so the command first runs `pnpm build:shared` (builds session-driver, catalogs, extension-ui and pi-sdk-driver; ran clean here).
   - `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-hierarchy-archive.spec.ts` passed (1 test, 40s) after one setup step: under Node 26.4.0 Electron's postinstall (`node_modules/electron/install.js`) exits 0 after extracting only part of the app and writes no `path.txt`, so the harness reported "Electron failed to install correctly". Cloning the complete Electron 37.10.3 `dist` and `path.txt` from the primary checkout's `node_modules/electron` fixed it. The implementer needs a complete Electron install before running e2e commands.
   - The Electron e2e `apps/desktop/tests/core/thread-hierarchy-archive.spec.ts` currently asserts that an incomplete child (`child-1`) and a stopped child (`child-3`) are skipped with the old reasons; it must be rewritten to expect them archived.

## Decisions

### D1. The app checks idleness only

`unfinishedChildReason` keeps three refusals: running or waiting ("Child thread is running or has queued messages"), queued ("Child thread has not started its work"), and a missing session. The `failed`, `stopped`, `incomplete` and "did not complete" refusals go. Rename it to say what it checks (for example `busyChildReason`) and rename `archiveFinishedChild` to `archiveIdleChild`.

### D2. The driver guard drops the outcome option and accepts `failed`

`archiveSessionIfIdle(sessionRef)` takes no `expect` argument. It refuses when anything is in flight, exactly as today, and accepts `record.status` `idle` or `failed`. After the checks it sets `record.archivedAt` before its first await (so a send in between still revives the thread, as today), then persists the snapshot the same way the user's archive does and emits `sessionUpdated`.

Alternative considered: keep `expect` and pass the outcome the app just read. Rejected: it keeps a refusal ("last run changed") that no longer protects anything, since any outcome is acceptable, and it keeps three pieces of code alive (`archiveSessionUnlessStopped`, `failedStopMarkWrites`, the `stopMarkWrites` wait) that exist only for it. A run that starts between check and write is still refused by the in-flight checks, which is the guarantee the user asked to keep.

Consequence: `archiveSessionUnlessStopped` is removed from the catalogs storage interface and the JSON store; `failedStopMarkWrites` and `stopMarkWrites` are removed from the supervisor, and `markStoppedReply` only writes the mark and logs a failed write. The host interface `archiveIdleSession(sessionRef)` drops its `expect` argument too, and `lastRunOutcome` stays on the host because child notices use it.

### D3. `stoppedByParent` is removed

With D1 there is nothing to exempt. `stop_child_thread` keeps its note, its supervision-loop update and its result text ("It is idle and can be archived.", still true).

### D4. Tool text

- `archive_child_threads` label: "Archive idle child threads".
- Description: archives idle direct child threads (not running, no queued messages, started their work) whatever their last run outcome, keeping history and drafts; running, queued, not-started and unrelated threads are skipped; archived threads can be restored from the sidebar.
- Prompt snippet and first guideline: "idle" instead of "completed"; the "only after the user explicitly asks" rule stays.
- The guideline "A stopped model turn alone does not prove the task is done" stays: it is about whether the user's work is done, not eligibility.
- `thread_ids` parameter: "Exact idle direct child thread ids returned by list_threads."
- `stop_child_thread` first guideline: keeps "only when a child's work must end now", replaces "It is not a way to make a child eligible for archive_child_threads." with "An idle child needs no stop before archive_child_threads."

The unit test checks the visible strings: no "completed" in the archive tool's label, description, snippet, guidelines and parameter description; "idle" present in label and description; a `stop_child_thread` guideline still says "only when a child's work must end now", one contains "An idle child needs no stop before archive_child_threads.", and none contains "eligible".

## Risks / Trade-offs

- [A child with a failed or stopped run may hold unfinished work the parent did not look at] -> The tool still only runs when the user asks, the existing guideline tells the parent to read the thread first, and archived threads keep their history and can be restored.
- [Removing `expect` breaks callers outside this repo] -> `PiSdkDriver` is internal to this monorepo; the only caller is the desktop app (finding 2).
- [Removing `archiveSessionUnlessStopped` loses an atomic catalog step] -> It only guarded the outcome. The write now goes through the same snapshot persistence as the user's archive, which has no outcome check either.
