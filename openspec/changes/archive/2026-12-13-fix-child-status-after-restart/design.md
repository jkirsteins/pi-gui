## Context

Backlog task TASK-281.6 (part of the performance epic TASK-281).

`toOrchestrationStatus` in `apps/desktop/electron/orchestration/app-store-orchestration.ts` returns `queued` for an idle child when `hasStartedRun` finds no worker reply in `store.transcriptFor(ref)`. The check exists for a real reason: the child record is saved before its prompt is sent, so without it a never-started child would read `complete`.

`transcriptFor` reads `sessionState.transcriptCache`, an in-memory map. Nothing saves it to disk. After a restart, a child's transcript is loaded only when its session is opened (`ensureSessionReady` -> `ensureTranscriptLoaded`) or when its parent is selected (`hydrateVisibleOrchestrationChildren`). So every finished child of another parent projects as `queued`. The wrong status is then saved, so the saved `status` field cannot repair it.

A `queued` child keeps a `monitoring` loop with a next run every 60 s. `reconcileDueSupervisionLoops` projects all children on every tick.

Separately, only `archive_child_threads` stops a child's loop (`updateChildSupervisionLoop(..., "stop", "Child thread archived.")`). The sidebar archive and the family archive (`archiveSession` and `archiveDescendants` in `apps/desktop/electron/workspace/app-store-workspace.ts`) archive the session but never touch the loop.

## Goals / Non-Goals

**Goals:**

- A child that finished before a restart has status `complete` after it.
- A child that never started stays `queued`.
- After a restart, no loop ticks for a finished or archived child, including loops saved as `monitoring` before the fix.
- `list_threads` and `archive_child_threads` do not treat a finished child as not started.
- No parent gets a message because of this change.

**Non-Goals:**

- Removing the `structuredClone` on every projection. That is TASK-281.5, which may run in parallel in the same file. This change stays small to limit conflicts.
- Any UI change.
- Restarting a stopped loop when a child is unarchived.

## Decisions

### 1. "Started" also reads the child's saved evidence

`hasStartedRun(store, ref, evidence)` returns true when the loaded transcript has a worker reply (as today) or when `evidence` has a record with `source === "worker-reported"` or `source === "command"`.

Why these two sources: `evidenceFromChildTranscript` creates them, and only from the same transcript items that `isWorkerResponse` accepts (an assistant message or a tool call). So they are a saved copy of "a worker reply existed". Both are needed: on the real data 3 children have `command` records but no `worker-reported` record, because the 80-record cap keeps the newest records and tool calls far outnumber replies (spike 2). A child that only ran tools before it stopped is in the same state. Other sources do not count: `orchestrator-accepted` is the "Child thread created" record every new child gets, `blocker` is also written when the initial prompt delivery fails, and the `orchestrator-*` records come from the parent's transcript.

Evidence is saved with each child and survives a restart (`toPersistedOrchestrationChildren` keeps it, capped at 80 records).

Alternatives rejected:

- The saved `status` field: the bug already overwrote it with `queued` on the user's data (495 of 498), so it cannot repair existing data.
- Loading child transcripts at startup: it costs disk reads for hundreds of archived children, the opposite of the performance goal.
- Catalog fields: the catalog session has `status`, `archivedAt` and `previewSnippet`. None says whether a worker replied.

Signature change: `toOrchestrationStatus(status, sessionRef, store, evidence = [])`. `projectOrchestrationChild` passes `child.evidence`. `busyChildReason` takes the child instead of the ref and passes `child.evidence`. `createChildThreadRecord` passes nothing, because a new child has no worker evidence.

### 2. Projection stops the loop of an archived child

In `projectOrchestrationChild`, when `session?.archivedAt` is set, the loop becomes `stopSupervisionLoop(child.supervisionLoop, status, nowIso, "Child thread archived.")` instead of `projectSupervisionLoop(...)`.

`stopSupervisionLoop` returns the loop unchanged when it is already `stopped`. Otherwise it returns a loop with status `stopped`, gate `stop`, no `nextRunAt`, the reason, `lastChildStatus`, `lastCheckedAt` and `stoppedAt` set to now. Returning the same object for a stopped loop keeps `supervisionPublishKey` stable, so a stopped loop causes no save and no emit on later ticks.

This covers every archive path, because every path ends with an archived session in the catalog. It also covers loops saved as `monitoring` before the fix: at startup the overdue loop makes the first tick run at once, the tick projects the child, and the loop stops.

The same result as `archive_child_threads` gives today, so a stopped loop stays stopped after an unarchive in both cases.

### 3. A finished open child uses the existing `wake` gate

No code change. `projectSupervisionLoop` already gives a `complete` or `failed` child status `attention`, gate `wake` and no `nextRunAt`. `nextSupervisionRunAt` skips a loop with no `nextRunAt`, so the timer is not armed for it.

### 4. Parent wakes: nothing to suppress

The lead asked what happens when hundreds of children flip from `queued` to `complete` at startup. Findings:

- The `wake` gate is a label. Nothing reads it except `list_threads` output and persistence (`grep -rn "supervisionGate\|\"wake\"" apps/desktop` confirms it; the archived task TASK-22 says the same).
- Parent completion notices (`child-completion-notice.ts`, `deliverChildNotice`) are sent only for a child with `noticeDue`. `noticeDue` is set when a parent starts a run in the child (`expectChildNotice`) and is cleared when the notice is sent. The startup path `reportInterruptedChildRuns` reads only `noticeDue`. Neither path reads `status` or the loop.

So the flip sends no message. The scenario test still asserts that no message reaches the parent, so a later change that ties notices to the status flip fails it.

## Spikes

All spikes ran in a throwaway copy at `/tmp/spike-281-6/repo` (made with `git archive HEAD`, then `pnpm install`). Nothing in the worktree changed.

1. Transcript after a restart. Code reading: `transcriptFor` is `sessionState.transcriptCache.get(key) ?? []` (`app-store.ts` line 882). The cache is in-memory (`session-state-map.ts` line 54) and is filled only by `ensureTranscriptLoaded`, `reloadTranscriptFromDriver`, `seedSession` and live events. No persistence code writes it. Result: confirmed, an unopened child returns `[]`.
2. Real data. Copied the user's `orchestration-children/` folder (498 child files; children no longer live in `ui-state.json`) and `catalogs.json`. Results: 495 children `queued`, 3 `running`. All 495 queued children have `worker-reported` or `command` evidence. All 495 sessions are idle and archived. 401 loops are `monitoring` with an overdue next run, max `iterationCount` 10,014. 94 loops are `stopped` (by `stop_child_thread` or `archive_child_threads`). No child lacks worker evidence. 3 children have `command` records and no `worker-reported` record; 495 have both; none has only `worker-reported`. Evidence sources over all children: `command` 19,771, `worker-reported` 5,700, `orchestrator-accepted` 498 (one "Child thread created" per child), `orchestrator-action` 218, `orchestrator-observed` 39, `blocker` 13.
3. Why archived children tick. All 401 monitoring children have an archived parent. 314 were archived within 60 s of their parent, which is the family archive. The 87 others were archived on their own, by the sidebar or the lifecycle's `archiveDescendants`. Neither path stops the loop. Result: the loop must stop from the archived session, not from the archive tool.
4. Archive tool in the real app. `archiveIdleChild` calls `ensureSessionReady` before `busyChildReason`, and `ensureSessionReady` loads the transcript. So in the real app the archive refusal after a restart only shows when the loaded transcript has no worker reply. The fix covers it anyway because the busy check uses the same status rule, and the scenario test covers it with a session that opens with an empty transcript.
5. Tests first. Wrote the scenario tests in the copy. On the current code all fail except the never-started test (finished child lists as `queued`; a loop still has a next run; archive skipped with "Child thread has not started its work") and the command-only child lists as `queued`. With the prototype fix from Decisions 1 and 2, all five pass. The existing suites `archive-child-threads`, `archived-thread-delivery`, `child-completion-notice`, `list-threads-all-projects` and `orchestration-evidence` still pass (31 tests with the new file).
6. Mutation. Counting any evidence as started (`evidence.length > 0`) makes the never-started test fail, so that test guards the original reason for the `queued` check. Dropping the `command` source makes the command-only test fail.
7. Prototype on real data. Ran one `reconcileDueSupervisionLoops` with the prototype over the copied 498 children and catalog, with no transcript loaded. Loops with a next run: 404 before, 0 after. Status: 498 `complete`. Loops: 495 `stopped`, 3 `wake`. Messages to parents: 0.
8. Command. `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/<spec> -g "<name>"`, run from the repository root, works and exits non-zero on failure.

## Risks / Trade-offs

- Evidence cap: a child keeps at most 80 evidence records, sorted newest first, with blocked, failed and accepted records first. A started child could lose all its worker records only if 80 newer or priority records exist. On the real data no child is in that state. Accepted.
- A child whose initial prompt delivery failed has only a `blocker` record and an idle session, so it still projects as `queued` and keeps ticking while open. This is today's behaviour, it is not a finished child, and the real data has no such open child. Left out.
- A child whose session is missing from the catalog keeps its saved status and loop. The real data has none. Left out.
- Unarchiving a child does not restart its stopped loop. `archive_child_threads` already behaves this way. Accepted.
- TASK-281.5 edits the same file. This change touches only the functions named in the proposal, so conflicts stay small.

## Review bar

The scenario tests drive the real orchestration owner (`createOrchestrationOwner`) with a fake host that looks like the app right after a restart: saved children, idle catalog sessions, and no loaded child transcript.

They prove:

- the status rule for started children (by `worker-reported` and by `command` evidence) and never-started children when no transcript is loaded;
- the status that `list_threads` reports;
- the busy check of `archive_child_threads`;
- that one supervision tick leaves no next run for finished open children and for archived children, including loops saved as overdue `monitoring`;
- that no message reaches the parent during that tick.

They leave out (accepted risk):

- the real `AppStore` restart wiring: that `transcriptFor` returns `[]` for an unopened child, and that startup arms the supervision timer so the first tick runs. Spike 1 and the code in `initializeInternal` establish these; no test runs a real restart.
- the timer itself (`scheduleOrchestrationSupervision`); the test calls the tick directly and checks `nextSupervisionRunAt`.
- rendering; the renderer does not show children's supervision state.
