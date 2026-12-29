# Design

## Context

See proposal.md - Why. Two app changes made tests stale:

1. Commit 64d05be5 (PR #151): `withoutChildRecords()` in `apps/desktop/electron/windows/window-owner.ts` empties `orchestrationChildren` in every push and every `getState()` reply. `openspec/specs/window-state-payload/spec.md` requires this, and it stays. The window gets `childThreadLinks` (`ChildThreadLink` in `apps/desktop/contracts/desktop-state.ts`: id, parent and child refs, title, status, role). `childThreadLinksOf` derives one link per record, in the same order, with the record's title and status.
2. Commit d57f79da ("Every thread message steers and shows only in the transcript"): a thread message is queued with mode `steer`, and `resolveQueuedComposerMessages` in `app-store.ts` leaves out every message with `threadMessage`. So the window's `queuedComposerMessages` never holds a message from another thread.

Main already has every value the tests need: `store.snapshot().orchestrationChildren` and `store.getQueuedComposerMessages(sessionRef)` (public, returns the whole queue). Main exposes test-only functions in the `if (appTestMode)` block of `apps/desktop/electron/main.ts` as `globalThis.__PI_APP_TEST_HOOKS`.

## Reproduction on the current code

Built `apps/desktop` in this worktree (base b78a056b) and ran the core specs with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background`.

The four files from the brief (54 tests, 3 workers): 5 failed, 49 passed.

| Test | Failure |
| --- | --- |
| turn-gate "a busy machine pauses a scheduled run and a reviewer, then resumes them" | `reviewer` undefined (line 558): `orchestrationChildren` is empty |
| turn-gate "follow-ups held at the gate all arrive in order" | poll at line 856 expected "Burst six", got `undefined` (2 of 2 runs) |
| same-project-thread-messages "a parent and its child message each other with the origin header" | `record` undefined (line 480) |
| ui-state-persistence "drafts, settings and child changes survive a quit right after the change" | line 216: got `[]` (2 of 2 runs at 1 worker; once at 3 workers it failed earlier, at the draft poll on line 186, under load) |
| ui-state-persistence "children in an older ui-state file move into the child store" | line 334: got `{}`. Every on-disk assertion before it passed, so the migration works |

child-completion-notice.spec.ts: all tests pass. Commit 1ccb17c1 already switched it to `childThreadLinks`. Nothing to do there.

The grep for other tests that read `orchestrationChildren` from the window found 13 more files. A run of them (79 tests, 4 workers) gave 33 failures:

- Same cause (an empty `orchestrationChildren` or the `childOf` helper in `stop-work-rig.ts` that polls it): child-parent-flag (1), orchestration-runtime-tools (2), parallel-streaming (1), runtime-process (5: lines 288, 312, 373, 937, 1837), thread-hierarchy-archive (1), turn-changes-main-block (1), and through `childOf`: archive-finished-task (1), archived-schedules-removed (1), stop-child-thread (4), task-done-stand-down (2), task-pull-requests (1), thread-archive-stops-work (1).
- Another cause: 9 runtime-process tests and 3 thread-pause tests. A rerun at 1 worker passed 8 of them. Four still fail: runtime-process lines 253, 1033, 1046 and 2182. They fail at a question card (the button "first option" or "blue" is not found; the forced-git card lacks the command text). That is outside this change.
- `turn-gate` "a child started over the limit waits visibly and starts when a slot frees" passes, but its check at line 308 is empty: `record` is always `undefined`, so `marker: false` always holds. This change makes it check main's record again.

## Spike

Scratch copy: `/tmp/fscrt-spike`, an APFS clone of this worktree. Full diff: `/tmp/fscrt-spike.diff`. It adds the two hooks and two helpers, and makes the test edits listed in tasks.md.

- **"Burst six" cause.** The test's poll reads the window's `queuedComposerMessages`. Since d57f79da it can never hold a thread message, so the poll always sees `undefined`. That is a stale test, not an app bug. The screenshot of the failure shows the child running with the brief and "Burst one" delivered, so the follow-ups do arrive. With the poll reading `store.getQueuedComposerMessages(childRef)` through the new hook, the test passed. Then, in 10 runs at 3 workers, it failed once: the final `expect.poll(...).toBe("idle")` timed out at the 5 s default while the child still ran (each steer can start one more model turn). With `{ timeout: 30_000 }`, the same timeout the other polls in this file use, it passed 10 of 10 at 3 workers. The final check is unchanged: the child's user messages equal the brief and then the six follow-ups in order.
- **The five tests from the brief.** With the hook and links, all 5 passed at 1 worker. The ui-state tests passed 6 of 6 when repeated. Once, at 3 workers, the migration test hit its 120 s limit: the app took 29 s and then over 70 s to quit, before the edited line. It passed every run at 1 worker, so this is load, not this change.
- **The other same-cause tests.** After the switch, every one passed its child lookup. All passed at 2 workers, except these:
  - runtime-process 937: line 948 still read `orchestrationChildren`. It passed after switching that line too.
  - stop-child-thread "a parent stops a child mid-tool-call and then archives it": 2 of 5 runs failed after the lookup. `archive_child_threads` said "Skipped ...: Child thread is running or has queued messages" right after `stop_child_thread`.
  - task-done-stand-down: 3 of 8 runs failed at other steps: "The Start thread click did not register" in `launchTask`, and the done card "PR #7 merged. Mark Ship it done?" not showing.

  These three failures happen after the child lookup, so they have another cause. On the current code these tests fail at the lookup every time, so we cannot compare. The user then asked to fix them too. See "Scope round 2" below.
- **Every scenario check in the delta specs** passed in the spike at 1 worker. The copied scenario "The prompt starts at once when every turn slot is taken" passed too.
- **`pnpm --filter @pi-gui/desktop run typecheck`** passed in the spike, and Prettier passed on the edited files.
- **Unrelated failure, fixed in scope round 2.** The guard test `scripts/state-owner-boundary.test.mjs` fails on the current code: it rejects `apps/desktop/electron/platform/worktrees/worktree-tracking.ts`, which uses `writeFileAtomicQueued`. That test is part of the check of the ui-state-persistence scenario "Only the UI state owner can write UI state".

## Scope round 2: the three issues found on `jk`

The user asked to fix these in this change too. Each was reproduced first. Spikes ran in `/tmp/fscrt-spike`; the round-2 diff (against f971e52e) is `/tmp/fscrt-spike-round2.diff`, and issue 4 ran in `/tmp/fscrt-base`. The machine's load average was 300 to 900 during these runs, because other threads were building Rust and running a simulator. That made the races more frequent, not less.

### Issue 1: the state-owner guard rejects the worktree tracker

- **Reproduced:** `node --test scripts/check-host-boundary.test.mjs scripts/state-owner-boundary.test.mjs` fails on the current code with `apps/desktop/electron/platform/worktrees/worktree-tracking.ts: uses writeFileAtomicQueued outside its owner module`.
- **Cause:** commit 23040b25 added `WorktreeTracker`. It saves its own file, `tracked-worktrees.json`, with `writeFileAtomicQueued`, like the other durable stores (pause store, script runs, workspace icons). It does not write UI state. It was never added to the `writeFileAtomicQueued` owners in `durableStateOwners`. Also, `application/app-store.ts` builds the file path (`join(options.userDataDir, "tracked-worktrees.json")`) and names the file in a log line, unlike the other stores, which keep their file name inside the store.
- **Fix (spiked):**
  - `WorktreeTracker`'s first constructor argument becomes `userDataDir`, and the tracker joins `tracked-worktrees.json` itself.
  - `app-store.ts` passes `options.userDataDir`, and its log says "the tracked worktrees file is invalid".
  - The guard gets a `worktreeTracker` constant, a token rule `/tracked-worktrees\.json/` owned by it, and the tracker in the `writeFileAtomicQueued` owners. Two fixture asserts check that the name is rejected in `app-store.ts` and accepted in the tracker.
  - The unit test `worktree-tracking.spec.ts` passes the folder `join(dir, "blocker")`.
- **Spike result:** all 16 tests of the two guard files pass. `check-host-boundary.mjs`, the desktop typecheck, `worktree-tracking.spec.ts` and `ui-state-owner.spec.ts` pass.
- **Effect on the contract:** the scenario "Only the UI state owner can write UI state" passes again. So the quit scenario's requirement can now be in the delta, and the quit scenario is reworded to name main's records read through the test hook (Decisions 4 is superseded).

### Issue 2: four runtime-process question tests

- **Reproduced at 1 worker:**
  - lines 253, 1033 and 1046 time out waiting for `getByRole("button", { name: "first option" | "blue" })`;
  - line 2182 fails because the card's text is only "Allow a forced git command?Show in transcriptAllow onceRefuseDismiss".
- **Cause: the tests are stale.** TASK-417 (commits 87a3364f and d4eeb6c9) redrew the question card inside the message box. Options are now `role="checkbox"` and are answered with the message box's Send. The card shows only the heading. The question body (the command and the folder) moved to the transcript record (`question-record.tsx`, `data-testid="question-record-body"`). The app works: `tests/helpers/question-cards.ts` already has `answerCard`, and other runtime-process tests use it.
- **Fix (spiked):**
  - lines 277, 1039 and 1054 call `answerCard(rig.window, "first option" | "blue")`;
  - the forced-git test keeps the heading assert on the card, and reads the command and the folder from `getByTestId("question-record-body").last()`, for both the first and the second command.
- **Spike result:** the 4 tests plus "a refused forced git command does not run" pass (5 of 5). The 3 git-force-guard unit tests copied into the delta pass.

### Issue 3a: stop, then archive, sees the child running

- **Reproduced:** "a parent stops a child mid-tool-call and then archives it" failed 2 of 8 runs at 2 workers, and 6 of 8 with logging that slowed the driver. Logging in `busyChildReason` showed the child as `session=running` with an empty queue at the archive call.
- **Cause: an app bug in the driver.** Logging every driver emit showed this order:
  1. `CANCEL-EMIT`, then `sessionUpdated idle`.
  2. Then 2 to 9 more `sessionUpdated running` updates over about 250 ms, with the record already idle.
  3. Then `idle` again.

  `cancelCurrentRun` (`session-supervisor.ts`) sends its idle update straight to the listeners. Updates the run built earlier still wait in `record.eventQueue`, built while the status was `running`. `withCurrentQueue` refreshes only their queue, not their status. They reach main after the idle update. A parent's `archive_child_threads` in the next model step reads `running` and skips the child. Queued thread messages being steers plays no part: the queue was empty.
- **Fix (spiked):** replace `await this.persistSnapshot(record); await this.emit(record, sessionUpdatedEvent(record));` with `this.queueDriverEvents(record, [sessionUpdatedEvent(record)]); await record.eventQueue;`. The idle snapshot is built at once, persisted by the queue step, and sent after everything queued before it. Stop returns only once it is sent.
  - Alternative: rewrite the status of stale snapshots at send time. Rejected: review fix R2 of turn-slots-and-load-pause already rejected moving status forward at send time, because main could see a run's own start event as idle.
  - Deadlock check: main handles each session's events in order and acks each after handling (`runtime-client.ts` `enqueueEvent`). So the old direct emit already waited for every event posted before it. The fix also waits for events not yet posted, through the same path. Runtime shutdown releases every pending ack (`runtime-host.ts` `closeAndExit`).
- **Spike results:**
  - New driver test `packages/pi-sdk-driver/test/stop-after-lagging-events.test.mts` (exact file: `/tmp/fscrt-stop-test.mts`). It holds one "running" update while the fake model streams, stops the run, and releases the hold after 50 ms. Without the fix it fails 4 of 4 (seven "running" updates after "idle"). With the fix it passes 8 of 8. The fake model must end its stream on the abort signal, as a real HTTP stream does; otherwise pi's `abort()` waits forever.
  - Driver suite: 333 passed, 0 failed.
  - The e2e test passed 12 of 12 at 3 workers and 40 of 40 in a full `stop-child-thread.spec.ts` run at 5 workers.
  - No regression in `stop-running-prompt`, `thread-pause`, `child-completion-notice`, `stop-child-thread`, `thread-archive-stops-work` and `queued-messages`: 37 of 37 at 2 workers.
  - A quit with three running workers passed 8 of 8 with and without the fix. Several earlier "app did not exit within 120 s" failures happened at a load average near 900, with and without the fix.

### Issue 3b: the done card never shows ("PR #7 merged. Mark Ship it done?")

- **Reproduced:** 2 of 30 runs of "entering done leaves threads, schedules and archive state outside the task alone" at 5 workers. State at the failure:
  - the lead is selected and idle, its composer is empty, and no thread has a queued message;
  - "MOVE TO DONE" reached no model request;
  - the transcript text read right before typing was empty.
- **Cause: a test race.** The test starts a second thread in the same task worktree, so both threads are titled "Ship it". Then it selects the lead through `piApp.selectSession` and types at once. The window was still switching, so the typed text went into the composer the switch replaced, and nothing was sent. The turn-gate tests already guard against the same lag ("The composer belongs to the thread the window shows, which can lag the selection").
- **Fix (spiked):** `moveToDone` first waits for `getByTestId("transcript")` to contain "Lead this task." (the lead's first message; the other thread's first message is "OTHER GATE=..."). Result: 0 failures in 40 runs at 5 workers, then 200 of 200 together with 3c.
- **A second Discuss failure seen once and not reproduced:** in one run of "entering done stops and archives ..." the lead started in stage Discuss, titled "Thread title", so no merge card came. `lifecycle.ts` writes a fresh Discuss state when `readState` returns nothing, and `writeState` is a plain `writeFileSync`. Logging every `readState` miss and `writeState` call found no miss and no Discuss write in the next 250 runs. It is not in this change; see Non-Goals.

### Issue 3c: "The Start thread click did not register"

- **Reproduced:** about 1 in 100 runs at 5 to 7 workers, always in the first start, about 0.5 s after the window loads.
- **Cause: a test race with a moving button.** Logging showed that `startThread` was never called, while the prompt was still filled, the button enabled and the view still New thread. A capture-phase listener then recorded one `pointerdown` at (1239, 604) on the button's icon and no `mousedown` or `click`. The button then sat at y 571 to 603, so the release landed 1 px below it and no click fired. A sampling spike in the same task-worktree setup showed the move: right after New thread opens, the button is at y 597.5 with the `runtime-status` line ("Starting pi..."). Within 50 to 100 ms it moves to y 571, sometimes through y 588 with a brief `model-onboarding-notice`. The composer is centered, so a line above it moves the button by half its height. Playwright's click checks that the target is stable over two frames, so a move between press and release slips through.
- **Fix (spiked):** in `startThreadFromSurface`, after `toBeEnabled` and before the click, `expect.poll` until three reads of the button's bounding box, 100 ms apart, are equal (timeout 10 s, message "The Start thread button kept moving"). This waits for the layout to settle. It does not retry the click.
  - Alternative: wait until the composer shows neither `runtime-status` nor `model-onboarding-notice`. Rejected: many callers seed agents without a default model, where a notice can stay, so that wait could hang.
  - Alternative: stop the composer from moving. Rejected for this change: it is a layout decision, and no one asked for it. See Non-Goals.
- **Spike result:** with 3b and 3c, task-done-stand-down passed 200 of 200 at 7 workers. All 17 core files that call `startThreadFromSurface` ran once at 4 workers with the change: 180 passed, 5 failed. The same 5 failed without the settle wait, and 4 of them failed again with the driver fix removed too. So they fail on `jk` for other reasons: merge-card "the merge card shows the pull request the app tracks", and epic-workflow "a task worktree thread runs its project's epic as a workflow", "a lead's question is answered through the workflow thread" and "a lead thread shows no card and no waiting mark". The last one fails on a strict-mode clash between a sidebar row and the new task pill with the same `data-session-id`. The fifth, quiet-notifications "a lead failure notifies", failed once, on a strict-mode clash between the composer and the error banner in the helper's own wait. See Non-Goals.

### Issue 4: the repository checks fail

Reproduced in a clean copy of b78a056b (`/tmp/fscrt-base`, made with `git archive`; its node_modules come from this worktree).

- **`pnpm lint` crashes (exit 134).**
  - **Cause: memory.** After 230 s ESLint stops with "FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory". The heap reached 4,070 MB, and this Node (26.4) has a heap limit of 4,192 MB. The config builds 11 typed-lint programs (`typedProject` in `eslint.config.mjs`), and typescript-eslint keeps every program in memory. The three desktop programs (`tsconfig.json`, `tsconfig.electron.json`, `tsconfig.lint.json`) overlap a lot. The config already has a comment that a program per example ran typed lint out of memory in CI. CI uses Node 22 on 16 GB Ubuntu runners, but no CI runs show on recent PRs, so CI did not catch it.
  - **Measured need:** with `NODE_OPTIONS=--max-old-space-size=12288`, lint finishes in 290 s at a peak resident size of 5.0 GB.
  - **Fix:** the root script becomes `"lint": "pnpm build:shared && node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js . --max-warnings 0"`. This calls ESLint's own bin, so it works on every OS without `cross-env`.
  - Alternative: merge the three desktop programs into one. Rejected for this change: they use different compiler options (DOM versus Node), and that is a lint design change. It is a candidate backlog item.
  - Alternative: drop typed rules for some files. Rejected: it weakens the check.
- **10 lint errors once lint finishes.** No guard test pins the `lint` script.
  - `apps/desktop/tests/core/epic-workflow.spec.ts` line 414 (3 errors): `JSON.parse` result used as `any`. Fix: `as { tasks: unknown[] }`.
  - `apps/desktop/tests/unit/lag-workload.spec.ts` lines 173 and 180 (4 errors): the same. Fix: `as { extensions: unknown }`.
  - `apps/desktop/tests/unit/workflow-plan.spec.ts` line 503 (1 error): "Unsafe call of a type that could not be resolved". It comes from a real type error: `push` on a `readonly WorkflowNode[]`. It shows only in lint, because `pnpm typecheck` does not compile `tests/`. Fix: build `expected` with `before.map(...)` and a new `nodes` array.
  - `packages/pi-sdk-driver/test/sent-from-phone.test.mts` lines 111 and 113 (2 errors): `void` promise chains, which `no-floating-promises` refuses (`ignoreVoid: false`). Fix: one `held.then(async () => { for await ... }).catch(() => undefined)`.
  - Spike: the three affected unit and driver tests pass (16 and 1), and `pnpm lint` exits 0 in 282 s at a 5.2 GB peak.
- **`pnpm format:check` reports 52 files** on b78a056b (the lead saw 54 on a later `jk`): 12 code files and 40 Markdown files under `openspec/`.
  - **The Markdown rewrite is lossy.** `prettier --write .` changes 44 Markdown lines in a way that alters their meaning:
    - it strips spaces inside code spans, so a scenario's expected spans `` `Some ` ``, `` `, ` `` and `` ` and ` `` become `Some`, `,` and `and`, and the `task-progress` spec's separator `` ` | ` `` becomes `` `|` ``;
    - around escaped backticks it joins words, giving "`scrollToItem`already" and "as`jk`".

    `openspec validate --specs` gives the same result before and after (41 failures that already exist), so validation does not catch this.
  - **Fix:** add `/openspec/**/*.md` to `.prettierignore` with a comment that says why. Then run `pnpm format`, which changes only the 12 code files, plus any code file a lint fix touched. `format-guard.test.mjs` still passes.
  - Alternative: reformat the Markdown and repair each damaged line by hand. Rejected: it is error-prone across 40 files, and every later edit would face the same rewrite.
  - Keep the reformat as its own commit, made last, so the earlier diffs stay readable.

## Goals / Non-Goals

**Goals:**

- Every test listed in Reproduction under "Same cause", plus the five tests from the brief, finds its child again and checks the same fields and values as before.
- The empty check in "a child started over the limit" checks main's record again.
- The state-owner guard passes and owns `tracked-worktrees.json` like the other durable files.
- The four runtime-process question tests pass against the current card.
- After a stop, main never hears the stopped thread running again.
- The two task-done-stand-down tests and "a parent stops a child mid-tool-call and then archives it" pass 5 times in a row at 3 workers.
- `pnpm lint` and `pnpm format:check` pass.

**Non-Goals:**

- Changing what the window receives.
- The New thread composer moving by up to 27 px when its "Starting pi..." line goes away. Users can hit it in the first moment after launch. It is a candidate backlog item; this change only makes the test wait for it.
- The Discuss start seen once in task-done-stand-down (3b). It was not reproduced in 250 runs. Making `writeState` atomic, or not writing Discuss over an unreadable `state.json`, is a candidate backlog item.
- The other failures found while running the callers of `startThreadFromSurface` (see 3c): merge-card "the merge card shows the pull request the app tracks", the three epic-workflow tests, and the one quiet-notifications failure. They fail without this change's code. They are candidate backlog items.
- Merging the three desktop typed-lint programs to cut lint memory.
- The other steps of `pnpm check` (architecture check, typecheck, baseline tests). They were not asked for and were not checked.
- `helpers/state-push-log.ts` counts child records in pushes on purpose, to prove that pushes carry none. It stays.
- The perf-lane test `tests/perf/parallel-children-profile.spec.ts`. It also reads `orchestrationChildren` from the window, so it has the same stale read. It is a measurement outside core CI, and no scenario could check it cheaply, so this change leaves it unchanged.
- "the first message after a crash shows the tool's question" (runtime-process line 1046) is fixed, but no scenario names it, and adding one would repeat "An extension's question is answered in the window". It runs in task 5.1.

## Decisions

1. **Read links where links suffice, read main's records only for fields the window lacks.** A test that needs only the id, refs, title or status reads `childThreadLinks`. This is what the window really gets, and it needs no hook. A test that needs the goal, transcript, latest transcript, evidence, `noticeDue` or `sourceToolCallId` reads `getMainChildRecords(harness)`. Alternative: read every child through the hook. Rejected: then the window-only helpers `childOf(window, ...)` and `sessionChildren(window)` would need a harness argument and more call-site edits, with no gain in what the tests check.
2. **Two narrow hooks, not a general "main state" hook.** `orchestrationChildren: () => store.snapshot().orchestrationChildren` and `queuedMessages: (sessionRef) => store.getQueuedComposerMessages(sessionRef)` sit next to `runtimeProcesses` in the existing test-mode block. Alternative: one hook that returns the whole `store.snapshot()`. Rejected: the snapshot still filters thread messages out of `queuedComposerMessages`, so the Burst test would still need the queue hook. The whole state is also large to serialize on every poll. The hooks exist only in test mode because the whole block does. No scenario guards this: no one asked for that guard, and the hooks add nothing outside the block.
3. **The Burst test waits on main's queue.** The poll keeps its purpose: all six follow-ups sit in the running child's queue before the child's reply is released. That is the race that review fix R2 of turn-slots-and-load-pause proved. Main's queue is the source the window list used to show. The only other change is the 30 s timeout on the final idle poll, which matches the file's other polls.
4. **Both ui-state-persistence restart scenarios name main's records.** In the first round, the quit scenario stayed out of the delta because its requirement carries a scenario whose check failed for issue 1. Issue 1 is now fixed, so that requirement is in the delta and the quit scenario says "main's child records, read through the main-process test hook". The test already reads them that way.
5. **One scenario for the fixed tests that no scenario covers yet.** These are orchestration-runtime-tools (2), parallel-streaming, runtime-process "a crash ends the shell commands ..." and thread-hierarchy-archive. They are checked under one new requirement in `window-state-payload`, which says where tests read child data. The Burst test gets its own scenario under the turn-slots requirement whose rule it proves ("Its messages SHALL arrive in order, once each"). Every other fixed test is already the check of an existing scenario, and those scenario texts name no state source. They are unchanged.
6. **The tracker owns its file name.** This follows the other stores: the guard's token rules can only keep a file name in one module if the path is built there.
7. **The stop fix orders the idle update; it does not rewrite old updates.** See issue 3a.
8. **Flaky checks run 5 times in the contract.** The checks of "Stop mid-tool-call, then archive" and of both stand-down scenarios add `--repeat-each=5 --workers=3`, so a gate run proves that they are stable, not just that they passed once. Each failed about 1 run in 4 to 15 before the fixes.
9. **Lint gets more heap; OpenSpec Markdown leaves Prettier.** See issue 4.

## Size

The delta has 24 scenarios. Only 5 are new or carry new behaviour:

- "Follow-ups held at the gate all arrive in order";
- "Core tests that read child records pass and compare the same fields";
- "The state-owner guard accepts the tracker and rejects the file name elsewhere";
- "A stopped run's earlier updates never reach the app after its idle update";
- "Lint passes".

Seven more are reworded or get a repeated check, "Formatting check passes" among them. The other 12 are copied unchanged, because a MODIFIED delta must carry its whole requirement. Keep one change: every part repairs a check that fails on `jk`, the parts share files (`runtime-process.spec.ts`, `electron-app.ts`, `stop-work-rig.ts`), and the first part is already built. Splitting would leave `jk` red until every slice merged.

## Risks / Trade-offs

- [Load-sensitive tests] The ui-state migration test (4 launches) and the Burst test can be slow under heavy parallel load. -> The Burst idle poll gets 30 s. The migration test's limit is unchanged. Its slow part is an app quit before the edited line, outside this change.
- [Tests depending on test hooks] A test that reads main's records no longer proves what the window shows. -> These tests check main's behaviour (goals, transcripts, evidence, queue order). `window-state-payload` and the sidebar tests already cover what the window shows.
- [Stop now waits for the event backlog] `cancelCurrentRun` returns after every queued update of the session is sent and acked, not only its own. -> The backlog is the run's own recent updates. The driver suite, the stop suites above and the quit test pass. A main handler that awaited a stop of the same session while handling one of its events would deadlock, but the old direct emit had the same wait for events already posted.
- [Settle wait is time-based] A layout change later than 300 ms after the button stops moving would not be covered. -> The measured moves all happened within 100 ms of New thread opening.

## Review bar

The scenario checks prove:

- Each fixed test finds its child again and passes, comparing the same fields as before.
- The Burst test still waits for all six follow-ups in main's queue before the release, and still checks their order.
- The state-owner guard accepts the tracker and rejects `tracked-worktrees.json` elsewhere.
- The forced-git question shows the command and folder in the question record.
- In the driver, no older "running" update follows a stop's idle update, and Stop returns only after the idle update is sent.
- `pnpm lint` finishes and passes, and `pnpm format:check` passes.
- Stop-then-archive and both stand-down tests pass 5 runs in a row at 3 workers.

Not covered, as accepted risks:

- That the hooks are missing outside test mode. This holds by placement in the `if (appTestMode)` block, not by a check.
- The perf-lane test, and the other items listed under Non-Goals.
- A stop deadlock through some other main handler path.
- How the New thread composer looks while it moves.
- That OpenSpec Markdown stays well formatted. It is no longer Prettier-checked.
- Lint memory on machines with less than about 6 GB free.
