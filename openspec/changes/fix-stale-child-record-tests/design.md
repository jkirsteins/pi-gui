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

  These three failures happen after the child lookup, so they have another cause. On the current code these tests fail at the lookup every time, so we cannot compare. See Non-Goals.
- **Every scenario check in the delta specs** passed in the spike at 1 worker. The copied scenario "The prompt starts at once when every turn slot is taken" passed too.
- **`pnpm --filter @pi-gui/desktop run typecheck`** passed in the spike, and Prettier passed on the edited files.
- **Unrelated failure.** The guard test `scripts/state-owner-boundary.test.mjs` fails on the current code: it rejects `apps/desktop/electron/platform/worktrees/worktree-tracking.ts`, which uses `writeFileAtomicQueued`. That test is part of the check of the ui-state-persistence scenario "Only the UI state owner can write UI state". See Decisions 4.

## Goals / Non-Goals

**Goals:**

- Every test listed in Reproduction under "Same cause", plus the five tests from the brief, finds its child again and checks the same fields and values as before.
- The empty check in "a child started over the limit" checks main's record again.

**Non-Goals:**

- Changing what the window receives. Changing any app behaviour.
- The four runtime-process question-card failures (lines 253, 1033, 1046, 2182).
- The intermittent stop-then-archive failure in stop-child-thread, and the Start-thread-click and done-card failures in task-done-stand-down.
- The failing state-owner guard for `worktree-tracking.ts`. It belongs to the worktree tracking work (PR #201 area).
- `helpers/state-push-log.ts` counts child records in pushes on purpose, to prove that pushes carry none. It stays.
- The perf-lane test `tests/perf/parallel-children-profile.spec.ts`. It also reads `orchestrationChildren` from the window, so it has the same stale read. It is a measurement outside core CI, and no scenario could check it cheaply, so this change leaves it unchanged.

## Decisions

1. **Read links where links suffice, read main's records only for fields the window lacks.** A test that needs only the id, refs, title or status reads `childThreadLinks`. This is what the window really gets, and it needs no hook. A test that needs the goal, transcript, latest transcript, evidence, `noticeDue` or `sourceToolCallId` reads `getMainChildRecords(harness)`. Alternative: read every child through the hook. Rejected: then the window-only helpers `childOf(window, ...)` and `sessionChildren(window)` would need a harness argument and more call-site edits, with no gain in what the tests check.
2. **Two narrow hooks, not a general "main state" hook.** `orchestrationChildren: () => store.snapshot().orchestrationChildren` and `queuedMessages: (sessionRef) => store.getQueuedComposerMessages(sessionRef)` sit next to `runtimeProcesses` in the existing test-mode block. Alternative: one hook that returns the whole `store.snapshot()`. Rejected: the snapshot still filters thread messages out of `queuedComposerMessages`, so the Burst test would still need the queue hook. The whole state is also large to serialize on every poll. The hooks exist only in test mode because the whole block does. No scenario guards this: no one asked for that guard, and the hooks add nothing outside the block.
3. **The Burst test waits on main's queue.** The poll keeps its purpose: all six follow-ups sit in the running child's queue before the child's reply is released. That is the race that review fix R2 of turn-slots-and-load-pause proved. Main's queue is the source the window list used to show. The only other change is the 30 s timeout on the final idle poll, which matches the file's other polls.
4. **Reword only the migration scenario in ui-state-persistence.** A MODIFIED delta must copy the whole requirement with all its scenarios. The quit scenario's requirement, "Saves are coalesced and survive a restart", also holds "Only the UI state owner can write UI state", and that check fails on the current code for the unrelated reason above. So that requirement stays out of the delta. The quit test reads the child's title from main's records through the hook. Then the scenario's current words, "`orchestrationChildren` in the app state has the child with its new title", are literally true of main's state. The migration requirement has only its own scenario, so it is reworded to say "main's child records, read through the main-process test hook".
5. **One scenario for the fixed tests that no scenario covers yet.** These are orchestration-runtime-tools (2), parallel-streaming, runtime-process "a crash ends the shell commands ..." and thread-hierarchy-archive. They are checked under one new requirement in `window-state-payload`, which says where tests read child data. The Burst test gets its own scenario under the turn-slots requirement whose rule it proves ("Its messages SHALL arrive in order, once each"). Every other fixed test is already the check of an existing scenario, and those scenario texts name no state source. They are unchanged.

## Risks / Trade-offs

- [Load-sensitive tests] The ui-state migration test (4 launches) and the Burst test can be slow under heavy parallel load. -> The Burst idle poll gets 30 s. The migration test's limit is unchanged. Its slow part is an app quit before the edited line, outside this change.
- [Tests depending on test hooks] A test that reads main's records no longer proves what the window shows. -> These tests check main's behaviour (goals, transcripts, evidence, queue order). `window-state-payload` and the sidebar tests already cover what the window shows.

## Review bar

The scenario checks prove that each fixed test finds its child again and passes, comparing the same fields as before. They also prove that the Burst test still waits for all six follow-ups in main's queue before the release and still checks their order. They prove nothing new about app behaviour, because no app code changes outside the test-mode hook block. Not covered, as an accepted risk: that the hooks are missing outside test mode (true by placement in the `if (appTestMode)` block, not by a check), the tests listed under Non-Goals (the perf-lane test among them), and the other-cause flakes in stop-child-thread and task-done-stand-down, whose child lookup this change fixes but whose later steps can still fail intermittently.
