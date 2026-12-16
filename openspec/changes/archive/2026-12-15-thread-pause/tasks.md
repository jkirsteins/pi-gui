## 1. Driver: end a run at the step boundary and resume it

- [x] 1.1 Write `packages/pi-sdk-driver/test/thread-pause.test.mts` with the tests "a pause waits for the step and makes no next request" and "a resumed run sends the saved step once, also after a restart", using the fixture pattern of `pi-boundary-lifecycle.test.mts` (scripted `streamFunction`, a custom gated tool, `restartedDriver()`, and for the fourth session an extension whose `agent_before_settle` returns `{ continue: true }` once, as `pi-boundary-lifecycle.test.mts` does). Run them and see them fail.
- [x] 1.2 Add `packages/pi-sdk-driver/src/compat/pi-step-end.ts` (`installStepEnd`, design decision 1) and install it on every `AgentSession` the supervisor adopts.
- [x] 1.3 Add `requestPause`, `resumeAfterPause`, `cancelCurrentRun(..., { keepQueue })` and `RunCompletedEvent.endedByPause` to `packages/session-driver/src/types.ts`, `SESSION_METHODS` in `packages/pi-sdk-driver/src/process/protocol.ts`, `PiSdkDriver`, `SessionSupervisor` and `apps/desktop/electron/runtime/runtime-driver.ts`. Keep pi's queue empty while `pauseRequested` (`queueWithPi` hands nothing to pi). Both tests in 1.1 pass with the commands in their scenarios' `Verified by` lines.
- [x] 1.4 Extend `pi-compat-boundary.test.mts` if it lists the compat seams, so the new seam is covered. Commit with the OpenSpec change folder, push, and open a draft pull request against `jk`.

## 2. Pause store and pause owner

- [x] 2.1 Write `apps/desktop/tests/unit/thread-pause.spec.ts` with "a pausing tree records which runs to continue and how", "the pause file decodes strictly and is never overwritten when bad", "a saved queue keeps its attachments and is never overwritten when bad" and "a pause on a workflow thread covers its running leads and starts no new lead" (the last one waits for 4.1 to pass). See them fail.
- [x] 2.2 Add `apps/desktop/electron/thread-pause/pause-store.ts` (with the saved queues of decision 2a), `pause-tree.ts` and `pause-owner.ts` (design decision 2). The first three tests pass with their `Verified by` commands.
- [x] 2.3 Wire the owner into `app-store.ts`: `runCompleted` -> `runEnded`, a status change to running -> `runStarted`, `onProcessLost` -> `processLost`, load at startup with the saved queues put into `queuedComposerMessagesBySession`, the queue save on every change in `updateQueuedComposerMessages`, the hand-over to the driver on open with `handedOver` (decision 2a), and `flushPersistence` waits for the store. In `onProcessLost`, skip `moveQueuedMessagesToDraft` for a thread in a pausing or paused tree. Add the `thread-pauses.json` and `thread-pause-queues/` owner to "Persistent data" in `docs/architecture.md`. Run `pnpm typecheck`.

## 3. Nothing starts in a paused tree

- [x] 3.1 Add "the turn gate holds every start of a paused tree" to `apps/desktop/tests/unit/turn-gate.spec.ts`. See it fail.
- [x] 3.2 Add `isPaused` to `TurnGateFacts`, the `TurnStartPaused` rejection and `isTurnStartPaused` (design decision 3). The new test and the existing `turn-gate.spec.ts` unit tests pass, including "the gate counts running turns without an open question and grants held starts in order".
- [x] 3.3 Route sends to a pausing or paused tree into the queue: `queueForRunningTurn` for the user's send, `alwaysQueue` and the `TurnStartPaused` fallback in `deliverBackgroundInstruction` (`app-store-composer.ts`). Run `pnpm typecheck`.

## 4. Notices and workflows

- [x] 4.1 Change `nextStarts(workflow, held)` and its caller in `app-store-workflows.ts` (design decision 5). The test "a pause on a workflow thread covers its running leads and starts no new lead" in `apps/desktop/tests/unit/thread-pause.spec.ts` passes with its `Verified by` command, and the existing `workflow-scheduler.spec.ts` unit tests pass.
- [x] 4.2 Skip the completion notice for a child listed in a paused tree, at run end and in `reportInterruptedChildRuns`, and keep its `noticeDue` (design decision 4). The check is the e2e scenarios in groups 5 and 7.

## 5. Thread header, sidebar and the e2e checks for one tree

- [x] 5.1 Let `apps/desktop/tests/helpers/scripted-openai-server.ts` hold a tool-call reply until a promise settles (add `hold?: Promise<void>` to the `tool` and `tools` replies).
- [x] 5.2 Write `apps/desktop/tests/core/thread-pause.spec.ts` with "a parent and its child pause together and resume together", "messages to a paused tree wait in the queue and arrive once on Resume" (bind the scheduled task to C with `create_scheduled_task` and `session_id: "current"`, and fire it with `fireDueScheduledTasks`, as `turn-gate.spec.ts` does), "stop now pauses at once and Resume says the step was cut off" and "a crash during a pause keeps the queue and Resume delivers it once" (A and its child C share A's runtime process; install the runtime fixture extension with `installRuntimeFixtureExtension` from `tests/helpers/runtime-process-fixture.ts` and use its `crash_on_signal` tool). See them fail.
- [x] 5.3 Add the contract fields and IPC calls, `thread-pause-chip.tsx`, the indicator variants and status marks, CSS and strings (design decision 7, first five bullets). The four tests pass with their `Verified by` commands.
- [x] 5.4 Run the existing `apps/desktop/tests/core/runtime-process.spec.ts` test "queued messages go back to the composer after a crash and are not sent" with its command in `openspec/specs/runtime-recovery/spec.md`; it still passes. Run the existing `apps/desktop/tests/core/turn-gate.spec.ts` and `child-completion-notice` core tests with the commands in `openspec/specs/turn-slots/spec.md`, `openspec/specs/load-pause/spec.md` and `openspec/specs/child-completion-notice/spec.md`. They pass. Commit and push.

## 6. Pause all and Resume all

- [x] 6.1 Add "pause all pauses running trees only and resume all resumes them" to `thread-pause.spec.ts`. See it fail.
- [x] 6.2 Add the "Pause all" button and the paused banner with "Resume all" in `sidebar.tsx`, `pauseAll` and `resumeAll` in the owner, and their IPC calls. The test passes. Commit and push.

## 7. Quit

- [x] 7.1 Change `close()` in `apps/desktop/tests/helpers/electron-app.ts` to answer the thread quit prompt with Quit now unless `globalThis.__piQuitPromptAnswered` is set (design decision 6). Run `apps/desktop/tests/core/app-quit.spec.ts` and the child-completion-notice test "a worker run cut off by quitting is reported after restart" with their spec commands; they still pass once 7.3 lands.
- [x] 7.2 Add "pause and quit waits for the step, and the tree comes back paused with its queue" and "quit now during the wait leaves the tree paused and cut off" to `thread-pause.spec.ts`, and "quit now in the quit prompt exits within 5 s and pauses nothing" to `apps/desktop/tests/core/app-quit.spec.ts`. Each test sets the marker and answers the prompt with its own `dialog.showMessageBox` wrapper, like `mockPromptAnswers` in `project-runs.spec.ts`. Paste the PNG image as the existing runtime-process test "queued messages go back to the composer after a crash and are not sent" does, and check the queued image with `.queued-composer-attachment--image` inside the `queued-composer-message` row. See them fail.
- [x] 7.3 Add the `quitThreads` state, the prompt, `pauseForQuit`, the wait, the `quitNow` IPC call, and the wait notice (design decision 6, and the last bullet of decision 7). The three tests pass with their `Verified by` commands, and the existing `app-quit.spec.ts` scenario passes with `--repeat-each 8`.

## 8. Close out

- [x] 8.1 Run `pnpm check` and fix what fails.
- [x] 8.2 Run every `Verified by` command in `openspec/changes/thread-pause/specs/` and confirm each passes. Verify the pause, Stop now, Resume and Pause and quit flows on the real Electron app with the desktop verification skill (`.agents/skills/verify-pi-gui/SKILL.md`), and record what was checked in the pull request.
- [x] 8.3 Review the diff for unused code, duplicate paths and shortcuts, simplify, rerun the affected checks, commit and push.

## Review fix round 1

Every scenario's text and `Verified by` command stay the same. Each fix adds regression assertions inside the test that a scenario's check already runs. Rebuild the driver before a driver test (`pnpm --filter "@pi-gui/pi-sdk-driver..." run build`), and run every command with the `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE` prefix from its `Verified by` line. For each fix, write the regression assertion first, run it on the current code and see it fail, then fix the code.

- [x] RF1.1 (finding 1, rule 1: queue loss during a pause) In `packages/pi-sdk-driver/src/session-supervisor.ts`, add `queueHeldFromPi: boolean` to `ManagedSessionRecord`, initialised `false` where `pauseRequested: false` is set. `requestPause` sets it to `true`, next to `pauseRequested = true`. It is set to `false` in exactly three places: (a) in `resumeAfterPause`, as the first line of `record.handQueueOnRunStart`, before `this.changeQueue(record)`; (b) in `startQueuedMessageWhenIdle`, inside the `changeQueue` update, right after `const starting = first;`; (c) in `cancelCurrentRun`, inside `if (!options.keepQueue)`. Replace the two queue guards that read `record.pauseRequested` with `record.queueHeldFromPi`: the send path (`if (!record.pauseRequested && heldByPi(...)`) and `changeQueue` (`if (record.pauseRequested) return;`). In `forgetDeliveredQueuedMessages`, return `record.queuedMessages` unchanged when `record.queueHeldFromPi` is true: nothing reaches pi while the queue is held, so nothing was delivered. `pauseRequested` keeps its other uses (`installStepEnd`, `endedByPause`). Regression test: in `packages/pi-sdk-driver/test/thread-pause.test.mts`, test "a pause waits for the step and makes no next request", first session. While the reply is held and after `requestPause`, call `replaceQueuedMessages(ref, [first])`, then `replaceQueuedMessages(ref, [first, second])`, both plain `followUp`. After the run ends, assert that `(await driver.openSession(ref)).queuedMessages` has the texts `["first", "second"]`. Then, still idle, call `replaceQueuedMessages(ref, [first, second, third])` and assert all three texts in order. Keep the existing assertion of one model request. It fails before the fix: the second call drops "first" (the reviewer's `/tmp/thread-pause-review.q2nXfZ/check/queue-loss.mts` got `["second"]`).

- [x] RF1.2 (finding 2, rule 1: an idle member's saved queue is ignored after restart) In `apps/desktop/electron/thread-pause/pause-store.ts` `load()`, remove the `wanted` set and its check. Return every queue file that decodes in `queues`, and every one that fails in `queueErrors`, keyed by thread key. Change the comment on `LoadedPauses.queues` to "Saved queues by thread key, of every queue file". In `pause-owner.ts` `load()`, after filling `this.trees`, compute `members` as the union of `this.threadsOf(tree)` keys over all loaded trees. Keep only the queues and queue errors whose key is in `members`. For each other key, log `[thread-pause] <key> belongs to no saved pause; left alone` and drop it. Store the kept errors in `this.queueErrors`, add the kept queue keys to `this.unhanded`, and return `{ trees, queues: kept, queueErrors: kept }`. `threadsOf` reads the topology, so `app-store.ts` keeps calling `threadPauses.load()` after the orchestration children and workflows are restored, as it does now. Regression test: in `apps/desktop/tests/unit/thread-pause.spec.ts`, test "a saved queue keeps its attachments and is never overwritten when bad", add a block. Topology `R -> C`; R runs and C is idle with the queue `["to idle child"]`. `pause(R)`, then `runEnded(R, { endedByPause: true })` and `flush()`. A new owner over the same dir and topology returns C's queue from `load()`. `resume(R)` puts C in `host.prepared` before any `host.resumed` entry, and C's queue file is gone after it. It fails before the fix: load logs C's file as belonging to no saved pause, and `queues` has no entry for C (the reviewer's repro "restore a paused tree's idle child's saved queue").

- [x] RF1.3 (finding 3, rules 1 and 2: a failed Resume loses the tree and its queues) Rewrite `resumeNow` in `pause-owner.ts` from the `tree.resuming = true` line on. Prepare the sessions as RF1.4 says. Then, for each listed thread, call `host.resumeAfterPause` and record `resumed` or the error; keep the first error. If no call failed: for every ref in `threads`, delete its key from `unhanded` and `writeQueue(key, [])` (log failures as now), delete the tree, `saveTrees()`, `host.changed()`. If any call failed: keep the tree, and set `tree.resuming = false`. Leave each failed thread listed with its `cut` value. Set `cut = true` on each thread whose resume succeeded, and call `this.requestPause(ref)` for it, so it stops after its first step and the tree is paused again. Remove no queue file. Then `saveTrees()`, `host.changed()`, and throw the first error. So a queue file is removed only when its tree is deleted, which happens only when every listed thread resumed. Regression test: same unit test, a new block. Tree `R -> C`, both run and each has one queued message. Both runs end by the pause. `host.resumeAfterPause` succeeds for R and rejects for C with `new Error("pi-gui is quitting")`. `resume(R)` rejects with "pi-gui is quitting", and `host.requested` ends with `R`. After `flush()`, a new `ThreadPauseStore(dir).load()` returns one tree listing R (cut true) and C (cut false), and both queues. It fails before the fix: the reload finds zero trees and no queues (the reviewer's repro "a failed Resume preserves the saved tree and its queue").

- [x] RF1.4 (finding 4, rule 1: Resume after a restart does not open a listed thread that has no queue) In `resumeNow`, replace the `prepareSession` loop with: for each `ref` of `threads`, call `await this.host.prepareSession(ref)` when `tree.threads.has(sessionKey(ref))` or `this.host.queueOf(ref).length > 0`. `prepareSession` is `ensureSessionReady`, which opens and subscribes the session, so main sees the run start. Regression tests: (1) unit, in "a pause on a workflow thread covers its running leads and starts no new lead" (see RF1.8): after `resume(W)`, `host.prepared` holds L and M, and each comes before that thread's entry in `host.resumed`. (2) e2e, in `apps/desktop/tests/core/thread-pause.spec.ts` test "quit now during the wait leaves the tree paused and cut off": after the relaunch, script C's reply to the cut-off note as `heldText(holdCBack.promise, "C back 8T")` on a new deferred, instead of the plain text reply. Its text still contains "C back 8T", so the later notice check holds. With A selected, click "Resume", then assert that C's sidebar row has `data-sidebar-indicator="running"` while that reply is held. Then resolve the deferred and go on as before. It fails before the fix: C is never opened in main, so its row stays unseen (the reviewer's Electron repro `pause-review-resume-all.spec.ts`).

- [x] RF1.5 (finding 5, rule 1: a corrupt queue file is accepted from its backup and then deleted) In `pause-store.ts` `load()`, for queue files, replace `if (read.corrupted && !read.recovered)` with `if (read.corrupted)`. The backup is one save older and can miss the newest message, so a corrupt primary is an error even with a valid `.bak`. In `writeQueue`, for an empty queue, replace `if (read.corrupted && !read.recovered)` with `if (read.corrupted)`, so it never unlinks a corrupt primary or its backup. In `pause-owner.ts`, `queueChanged` and `saveQueues` skip a thread whose key is in `this.queueErrors` and log `[thread-pause] not saving the queue of <key>: its saved file could not be read`, so the bad bytes are never overwritten. Leave the pause file's own read as it is. Regression test: in "a saved queue keeps its attachments and is never overwritten when bad", a new block. Save tree R, write R's queue `["older"]`, then `["newer"]` (so the `.bak` holds `["older"]`), then overwrite the primary with `{truncated`. A new owner's `load()` reports a queue error for R. `resume(R)` rejects with a message that matches `/could not be read/` and contains R's queue file name. A `queueChanged(R, [m])` call follows. After `flush()`, the primary still reads `{truncated` and the `.bak` bytes are unchanged. It fails before the fix: load recovers from the `.bak`, Resume succeeds, and the primary is deleted (the reviewer's repro "valid backup does not permit deleting malformed primary queue").

- [x] RF1.6 (finding 6, rule 1: Pause reaches the run only after the saves) In `pause-owner.ts` `pause()`, start the pause requests before the first await. Right after `this.trees.set(...)`, add `const asking = Promise.all(running.map((ref) => this.requestPause(ref)));`. Then `await this.saveTrees(); await this.saveQueues(tree); this.host.changed(); await asking;`. Nothing in `pause()` before that line may await. Change `pauseAll()` to `await Promise.all(roots.map((root) => this.pause(root))); return roots;`, so every tree's requests go out before any save finishes. Regression test: in `apps/desktop/tests/unit/thread-pause.spec.ts` test "a pausing tree records which runs to continue and how", add a first block with its own dir and owner. Two top-level trees R1 and R2 each have one running thread. Replace `store.saveTrees` with a wrapper that waits on a held promise, then calls the original. Call `pauseAll()` without awaiting. Assert at once that `host.requested` holds R1 and R2. Then release the write and await `pauseAll()`. It fails before the fix: `host.requested` is empty while the write is held (the reviewer's repro "pause asks the running step to end before waiting on persistence"; real pi made 2 requests in `pause-late-rpc.mts`).

- [x] RF1.7 (finding 7, rule 1: a pause during a lead's start does not stop it) In `apps/desktop/electron/workflows/app-store-workflows.ts` `startLeads`, change the check after `fetchBase` to `if (host.isArchived(workflowRef) || host.isPaused(workflowRef)) { await patch(id, node.taskId, { status: "waiting" }); return; }`, where `workflowRef = { workspaceId: workflow.workspaceId, sessionId: workflow.sessionId }` is declared once at the top of the loop body and also used by the two calls above. Update the comment to "archived or paused during them". The test is RF1.8.

- [x] RF1.8 (finding 8, rule 3: the workflow check does not use the runner) Move `makeRepo`, `node`, `record` and `fakeHost` from `apps/desktop/tests/unit/workflow-runner.spec.ts` into a new `apps/desktop/tests/helpers/workflow-runner-fixture.ts`, export them, and import them in `workflow-runner.spec.ts`. Rewrite the test "a pause on a workflow thread covers its running leads and starts no new lead" in `apps/desktop/tests/unit/thread-pause.spec.ts` to drive the real runner from `createWorkflowOwner`.
  - Set up `makeRepo()`. The workflow record has id `w`, thread W, concurrency 3, node TASK-1.1 `running` with lead L, and waiting nodes TASK-1.2 and TASK-1.3. The pause owner's topology is `childLinks: [L -> M]` and `workflows` from the fake host's live workflow list. L and M run.
  - Build `fakeHost(...)` with these overrides. `isPaused: (ref) => pauseOwner.isPaused(ref)`. `saveWorkflows` saves, and on its first call only, then awaits `pauseOwner.pause(ref("W"))`. `startLead` counts its calls in order and returns `{ ref: ref("lead-<n>"), path: project }`.
  - Keep the four tree assertions at the top: the pause tree, the roots, top-level, and the refused pause of L.
  - `await runner.tick()`. Assert: `startLead` was not called, TASK-1.2 is `waiting` again, `host.requested` is L and M, and L and M are `pausing`.
  - `await runner.tick()` again, and `startLead` is still not called.
  - End L's and M's runs by the pause; both are `paused`.
  - `resume(W)`. Assert the RF1.4 order (`prepared` before `resumed`), and that both resumes carry `RESUMED_NOTE`.
  - `await runner.tick()`. `startLead` was called for TASK-1.2, then TASK-1.3.
  - Remove the direct `nextStarts` calls.
    It fails before RF1.7: the pause lands during the status save, and `startLead` runs once (the reviewer's repro `pause-review-workflow.spec.ts`). It also fails if `|| paused` is removed from the runner's `nextStarts` call, because the second tick then starts a lead.

- [x] RF1.9 (finding 9, rule 1: Pause and quit waits for trees started after the choice) In `apps/desktop/electron/application/app-store.ts`, change `quitWait` to `ReadonlySet<string> | undefined`, the keys of the threads to wait for. `pauseForQuit()` sets it, after `pauseAll()`, to the `sessionKey`s of every thread whose status is `running` at that moment. Add `private quitWaitRemaining(): number`, which counts the keys whose thread still has status `running`. `quitWaitDone()` returns `this.quitWait !== undefined && this.quitWaitRemaining() === 0`. The state projection shows `quitWait: { threads: this.quitWaitRemaining() }`. `clearQuitWait()` sets it to `undefined`. Regression test: in `apps/desktop/tests/core/thread-pause.spec.ts` test "pause and quit waits for the step, and the tree comes back paused with its queue", create a third top-level thread E before the quit request. Script E's reply to "unrelated 6" as `heldTool` on a deferred that is resolved only in the test's `finally`, after the app has exited. During the wait, after the existing sends, send "unrelated 6" in E's composer and wait until E is running. Then release A's and C's replies, and assert that the app exits on its own with code 0 while E's reply is still held. After the relaunch, E shows no pause state. The rest of the test is unchanged. It fails before the fix: the app keeps waiting for E (the reviewer's Electron repro `pause-review-quit-wait.spec.ts` was still running after 6 s).

- [x] RF1.10 (finding 10, rule 5: `apps/desktop/tests/AGENTS.md`, "Do not add IPC/state shortcuts for visible behavior unless the product surface does not exist yet") In `apps/desktop/tests/core/thread-pause.spec.ts`:
  - Rewrite `select(rig, ref)` to click the visible row. Read the state with `getDesktopState` to find `ref`'s title and its chain of ancestors (orchestration child links and workflow leads). For each ancestor from the top down, click the sidebar button whose accessible name is `Expand children of <ancestor title>`, only when its `aria-expanded` is `"false"`. Then call `clickSession(rig.window, title)` from `tests/helpers/electron-app.ts` and keep the header title check.
  - Rewrite `setSettings` as `setTurnLimit(rig, cap: number)`. Click "Settings", then "Agent turns". In the `settings-surface`, make sure the "Limit turns at once" switch is on, fill "Turns at once" with `String(cap)` and press Enter, as `turn-gate.spec.ts` does at its "Agent turns" steps. Wait until the field shows the value, then call `select` on the thread the test goes on with. Use it in "a parent and its child pause together and resume together" instead of `setSettings(rig, { capEnabled: true, cap: 1 })`.
  - Remove the `piApp.selectSession` and `piApp.setTurnSlotSettings` calls. The `electronApp.evaluate` calls that mock `dialog.showMessageBox` and call `app.quit()` stay: they stand in for the OS quit request and the native dialog, as `project-runs.spec.ts` does.
    The check: every `apps/desktop/tests/core/thread-pause.spec.ts` scenario command passes, and `grep -n "piApp" apps/desktop/tests/core/thread-pause.spec.ts` prints nothing.

- [x] RF1.11 Run every `Verified by` command in `openspec/changes/thread-pause/specs/`, plus `apps/desktop/tests/unit/workflow-runner.spec.ts`, `pnpm typecheck` and `pnpm format:check`. All pass. Commit and push after each fix that passes, with no rebase or force-push.

## Review fix round 2

Every scenario's text and `Verified by` command stay the same. Write each regression assertion first, run it on the current code and see it fail, then fix the code. Use the command prefixes from round 1.

- [x] RF2.1 (round 1 finding 9, still open, rule 1: the quit wait keys are taken after awaits) In `apps/desktop/electron/application/app-store.ts`, rewrite `pauseForQuit` so it takes everything before its first await, in the same synchronous run as the user's answer. `main.ts` already calls it with no await between the dialog's answer and the call; keep that.

  ```ts
  async pauseForQuit(): Promise<void> {
    // Taken before any await: these are the threads running when the user chose.
    this.quitWait = new Set(<sessionKeys of every session with status "running">);
    const pausing = this.threadPauses.pauseAll();
    this.emit();
    try {
      await pausing;
    } catch (error) {
      this.quitWait = undefined;
      this.emit();
      throw error;
    }
    this.emit();
  }
  ```

  Remove `await this.initialize()` from it: the quit prompt shows only when `runningThreadCount()` is above 0, so the store has already started. `ThreadPauseOwner.pauseAll()` already picks its roots and runs each `pause()` up to its first await when it is called (RF1.6), so the paused trees are also fixed at that moment. A tree that starts later is neither paused nor waited for, and the quit cuts it off.
  Regression test: in `apps/desktop/tests/core/thread-pause.spec.ts` test "pause and quit waits for the step, and the tree comes back paused with its queue", move E's start to before the wait notice:
  - Before the second `askToQuit`, patch `fs/promises.open` in main with `rig.harness.electronApp.evaluate`, as the reviewer's `/tmp/thread-pause-review.q2nXfZ/round1/apps/desktop/tests/core/pause-review-quit-snapshot-race.spec.ts` does. The patch holds the first `open` whose path matches `/thread-pauses\.json\..*\.tmp$/`, puts the original back, and sets `globalThis.pauseSaveHeld = true` and `globalThis.resumePauseSave`.
  - Call `askToQuit(rig)` (the prompt answers "Pause and quit"), and poll until `pauseSaveHeld` is true.
  - Move the existing E step ("unrelated 6" in E's composer, then E running) here, while the write is held. Then call `resumePauseSave()`.
  - The existing assertion that the notice reads "Waiting for 2 threads to finish their step..." must then pass. The rest of the test is unchanged: the "while waiting 4" and "agent note 7" sends, A's and C's releases, the exit on its own while E's reply is held, and the relaunch.
  - In the `finally`, call `resumePauseSave?.()` too, ignoring errors.
    It fails before the fix: the keys are taken after `pauseAll()` resolves, so E is counted and the notice reads "Waiting for 3 threads" (the reviewer's repro got 2 for 1).

- [x] RF2.2 (new finding, rule 1: a corrupt queue file is replaced when its thread is paused later) Close the class at the store's write boundary.
  - In `apps/desktop/electron/thread-pause/pause-store.ts` `writeQueue`, read the file once at the top of the queued work, for every call: `const read = await readJsonWithBackup(path); if (read.corrupted) fail(\`${path} could not be read: the file is not valid JSON; it was left unchanged\`);`. Then, for a non-empty queue, call `writeFileAtomicQueued(path, contents, decodeQueueFile)`as now. That call refuses a valid JSON file that does not decode. For an empty queue, keep the existing steps after the read: return when nothing is saved,`decodeQueueFile(read.value)`, then unlink both files. All writes go through the store's `enqueue`, so nothing in the process changes the file between the read and the write. No caller can now replace a corrupt primary, with or without a valid `.bak`.
  - In `apps/desktop/electron/thread-pause/pause-owner.ts` `load()`, keep every queue error, not only those of saved members. Replace the second loop with `for (const [key, error] of loaded.queueErrors) queueErrors.set(key, error);`. A thread paused later then still fails Resume with the error that names its file. Queues that decode are still filtered by membership, as now.
  - Remove `skipUnreadableQueue` and its two calls in `saveQueues` and `queueChanged`: the store now refuses those writes, and the existing `.catch` logs the refusal.
    Regression test: in `apps/desktop/tests/unit/thread-pause.spec.ts` test "a saved queue keeps its attachments and is never overwritten when bad", add a block from the reviewer's repro `/tmp/thread-pause-review.q2nXfZ/round1/apps/desktop/tests/unit/pause-review-corrupt-orphan.spec.ts`:
  - R is in no saved tree. Write R's queue `["correct backup"]`, then `["newer primary before corruption"]`, and overwrite the primary with `{truncated`. Keep the `.bak` bytes.
  - A new owner's `load()` returns no queue for R.
  - R then runs with the queue `["new queue"]`. `pause(R)`, `queueChanged(R, [m])` and `flush()` follow.
  - The primary still reads `{truncated` and the `.bak` bytes are unchanged.
  - A direct `store.writeQueue(key(R), [m])` rejects with `/could not be read/`.
  - After R's run ends by the pause, `resume(R)` rejects with a message that contains R's queue file name.
    It fails before the fix: after `pause(R)` the primary holds the new queue.

- [x] RF2.3 Run every `Verified by` command in `openspec/changes/thread-pause/specs/`, `pnpm typecheck` and `pnpm format:check`. All pass. Commit and push after each fix that passes, with no rebase or force-push.

## Review fix round 3

Every scenario's text and `Verified by` command stay the same. Write the regression assertion first, run it on the current code and see it fail, then fix the code. Use the command prefixes from round 1.

- [x] RF3.1 (new finding, rule 1: Quit now pressed during the pause save is lost) Close the class in main: after the user chooses Pause and quit, main accepts Quit now in every state, so no press of the visible button is dropped, whenever the notice shows. Keep the early publish from RF2.1: the notice then shows at once, also during a slow save.
  - In `apps/desktop/electron/main.ts` `askToPauseThreads`, in the `response === 0` branch, set `quitThreads = "waiting"` before `await quittingStore.pauseForQuit()`, not after it.
  - Right after that await, add `if (quitThreads !== "waiting") return;`: Quit now was pressed during the save and the app is already quitting. Then create a window if none is open and subscribe `finish`, as now.
  - At the top of the `catch` block, add `if (quitThreads === "done") return;`, so a failed save after Quit now does not set `quitThreads` back to `"idle"`.
  - `quitNowDuringWait` stays as it is: it acts in `"waiting"`, which now holds from the user's choice until the app quits.
  - `before-quit` already holds every other quit request while `quitThreads` is `"waiting"`.
  - The quit flush (`flushPersistence`, which waits for `threadPauses.flush()`) then waits for the held pause save, inside the existing 5 s `QUIT_FLUSH_TIMEOUT_MS`, so the tree is saved before the app exits.
  - Leave `app-store.ts` `pauseForQuit` as RF2.1 made it.
    Regression test: in `apps/desktop/tests/core/thread-pause.spec.ts`:
  - Move the inline `fs/promises.open` patch of "pause and quit waits for the step, and the tree comes back paused with its queue" into a helper `holdPauseSave(rig): Promise<void>` next to `releasePauseSave`. The helper only installs the patch; each test polls for `pauseSaveHeld` itself. Use the helper in that test, with no other change to it.
  - In test "quit now during the wait leaves the tree paused and cut off", call `holdPauseSave(rig)` before `askToQuit(rig)`. Poll until `pauseSaveHeld` is true. Expect `quit-wait-now` to be visible. Start `exited = exitCodeOf(rig)`, note `clicked = Date.now()`, click `quit-wait-now`, then call `releasePauseSave(rig)`.
  - Replace `expect(await exited).toBe(0)` with `expect(await Promise.race([exited, new Promise((resolve) => setTimeout(() => resolve("still running"), 5_000))])).toBe(0)`, and keep `expect(Date.now() - clicked).toBeLessThan(5_000)`.
  - In the `finally`, call `releasePauseSave(rig)` too, ignoring errors. The rest of the test (the relaunch, A and C paused, the cut-off notes, the notice) is unchanged. It also proves that the held tree save still reached disk before the exit.
    It fails before the fix: the click reaches main while `quitThreads` is `"asking"`, `quitNowDuringWait` returns, and after the save is released the app keeps waiting for the held replies. The race then gives "still running" (the reviewer's `/tmp/thread-pause-review.q2nXfZ/round2/apps/desktop/tests/core/pause-review-quit-now-during-save.spec.ts` still showed the notice after 6.5 s).

- [x] RF3.2 Run every `Verified by` command in `openspec/changes/thread-pause/specs/`, `pnpm typecheck` and `pnpm format:check`. All pass. Commit and push after the fix passes, with no rebase or force-push.

## Review fix round 4

Every scenario's text and `Verified by` command stay the same. Write each regression assertion first, run it on the current code and see it fail, then fix the code. Use the command prefixes from round 1.

### Audit: from the quit prompt's answer to the exit

Facts the audit rests on. They come from the code at 5c1fba82.

- Pause and quit runs `pauseForQuit()`. It takes the wait keys and calls `pauseAll()` before any await (RF2.1), and main is in `waiting` from the choice on (RF3.1).
- `pause()` sets the tree in memory and sends the pause requests synchronously. Today it then awaits the tree write, and only after that enqueues the queue writes, one after another.
- The quit flush runs `flushPersistence()`, which ends with `threadPauses.flush()`. That awaits a Resume in progress, then `store.flush()`, which awaits one snapshot of the store's write chain. The flush runs in parallel with `shutdownRuntimes`, under the 5 s `QUIT_FLUSH_TIMEOUT_MS`.
- Every pause file and queue write is atomic (temp file, then rename), so a write cut off by the exit leaves the old file.
- At shutdown, the runtime host unsubscribes every watched session before it closes them (`runtime-host.ts` `closeAndExit`). So shutdown sends main no run events: no `runEnded` removes a listed thread, and no empty queue snapshot deletes a queue file. `sessionClosed` deletes main's in-memory queue directly, without a file write.

| #   | Case                                                                        | Must be on disk at exit                                                                                                      | Today                                                                                                                                                                          | After RF4.1                                                                                                                                                                                                                           |
| --- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Pause and quit, then Quit now before the tree write starts                  | Tree with every running thread `cut: true`, and every member's queue                                                         | No. The flush snapshot holds only the tree write; the queue writes are enqueued later and missed                                                                               | Yes. All writes are enqueued at `pause()`, and the flush waits until the chain is stable                                                                                                                                              |
| 2   | Quit now during the tree write (the reviewer's repro)                       | Same as 1                                                                                                                    | No (same reason)                                                                                                                                                               | Yes                                                                                                                                                                                                                                   |
| 3   | Quit now during queue write k                                               | Same as 1                                                                                                                    | No. Queue writes k+1 and later are not enqueued yet                                                                                                                            | Yes                                                                                                                                                                                                                                   |
| 4   | Quit now after `pauseForQuit` resolved (wait notice)                        | Same as 1, with `cut: false` for runs already ended by the pause                                                             | Yes, except writes enqueued during the flush (row 9)                                                                                                                           | Yes                                                                                                                                                                                                                                   |
| 5   | Pause and quit, every run ends, the app quits on its own                    | Tree with `cut: false` for those runs, and the queues                                                                        | Yes, except row 9                                                                                                                                                              | Yes                                                                                                                                                                                                                                   |
| 6   | Cancel                                                                      | No change: nothing was paused                                                                                                | Yes                                                                                                                                                                            | Yes                                                                                                                                                                                                                                   |
| 7   | The tree write fails (for example, the disk is full)                        | Nothing more can be written. The app must not quit as if the pause were saved, and the next quit must try again              | No. `pause()` swallows the error, the app quits, and the threads come back unpaused. Their queues sit in files that load as belonging to no saved pause, so they are not shown | `pause()` rejects after sending the requests and trying the queue writes. Pause and quit then shows the error and stays open, with the trees still paused in memory. Every later flush, and so every quit, tries the tree write again |
| 8   | A queue write fails                                                         | Retry at quit; never replace a corrupt queue file (RF2.2)                                                                    | No retry: the message is only in memory and lost at exit                                                                                                                       | Logged and retried at every flush. The store still refuses a corrupt file                                                                                                                                                             |
| 9   | A run ends by the pause during setup or during the flush                    | `cut: false` if its write lands, else `cut: true`. Both are safe: a thread counts as cut off until its pause end is reported | `cut: true` if the `runEnded` write was enqueued after the flush snapshot                                                                                                      | The flush waits for every write enqueued before the chain went quiet, within 5 s. Later ones leave `cut: true`                                                                                                                        |
| 10  | A thread of a paused tree starts during setup (a start granted just before) | That thread listed `cut: true`                                                                                               | Missed if the `runStarted` write was enqueued after the snapshot                                                                                                               | Covered like row 9                                                                                                                                                                                                                    |
| 11  | A thread of an unrelated tree starts during setup                           | Nothing: neither paused nor waited for, and the quit cuts it off (RF2.1)                                                     | Yes                                                                                                                                                                            | Yes                                                                                                                                                                                                                                   |
| 12  | Quit now in the first prompt                                                | Nothing new; trees paused earlier are already saved                                                                          | Yes                                                                                                                                                                            | Yes                                                                                                                                                                                                                                   |
| 13  | Normal quit with no running thread                                          | Every paused tree and queue, with in-flight queue writes and a Resume in progress finished                                   | Yes, except a write enqueued during the flush (row 9)                                                                                                                          | Yes                                                                                                                                                                                                                                   |
| 14  | A second quit request                                                       | Unchanged. `before-quit` holds it in `asking` and `waiting`; during the flush it joins the running flush                     | Yes                                                                                                                                                                            | Yes                                                                                                                                                                                                                                   |
| 15  | `pauseForQuit` rejects after Quit now was pressed                           | Same as 1, with the tree write tried again at the flush                                                                      | The app quits without retrying a failed tree write                                                                                                                             | Retried at the flush (row 7)                                                                                                                                                                                                          |

Two gaps besides the reported one (rows 1 to 3): a failed tree write was silent and never retried (row 7, and 15 through it), and a failed queue write was never retried (row 8). Writes enqueued while the flush runs were also missed (rows 9, 10 and 13). The fix closes all three with one shape: every write is in the store's chain the moment it is decided, the flush waits for the whole chain, and failed writes are tried again at the flush.

### Fix

- [x] RF4.1 Pause setup writes go into the store's chain at once, and the quit flush waits for the whole chain.
  - **Store flush waits until the chain is stable.** In `apps/desktop/electron/thread-pause/pause-store.ts`, replace `flush()` with:
    ```ts
    async flush(): Promise<void> {
      for (;;) {
        const pending = this.pending;
        await pending.catch(() => undefined);
        if (pending === this.pending) return;
      }
    }
    ```
    Change its comment to "Resolves once no save is queued or running, also ones queued while it waits." The quit flush's existing 5 s bound limits it.
  - **`pause()` enqueues every write before its first await.** In `apps/desktop/electron/thread-pause/pause-owner.ts`, replace everything from `this.trees.set(...)` to the end of `pause()` with:
    ```ts
    this.trees.set(sessionKey(root), tree);
    // Every request and every write starts before anything is awaited, so a quit flush that
    // begins during the setup waits for all of them.
    const asking = Promise.all(running.map((ref) => this.requestPause(ref)));
    const treeSave = this.saveTreesOrThrow();
    const queueSaves = this.threadsOf(tree).flatMap((ref) => {
      const queue = this.host.queueOf(ref);
      return queue.length > 0 ? [this.saveQueue(ref, queue)] : [];
    });
    this.host.changed();
    await Promise.all([...queueSaves, asking]);
    try {
      await treeSave;
    } catch (error) {
      throw new Error(`The paused threads could not be saved: ${reason(error)}`);
    }
    ```
    `reason(error)` is `error instanceof Error ? error.message : String(error)`; add it as a module function. `saveTreesOrThrow` and `saveQueue` call the store before their first await, so both writes are in the chain when `pause()` returns its promise. Remove `saveQueues`.
  - **Failed writes are recorded and tried again.** Add `private treesSaveFailed = false;` and `private readonly queueSaveFailed = new Map<string, ThreadRef>();`.
    ```ts
    private async saveTreesOrThrow(): Promise<void> {
      const saving = this.store.saveTrees(this.serialize());
      try {
        await saving;
        this.treesSaveFailed = false;
      } catch (error) {
        this.treesSaveFailed = true;
        throw error;
      }
    }
    private saveTrees(): Promise<void> {
      return this.saveTreesOrThrow().catch((error: unknown) => {
        console.warn("[thread-pause] saving the paused trees failed", error);
      });
    }
    private saveQueue(ref: ThreadRef, messages: readonly QueuedComposerMessage[]): Promise<void> {
      const key = sessionKey(ref);
      return this.store.writeQueue(key, messages).then(
        () => {
          this.queueSaveFailed.delete(key);
        },
        (error: unknown) => {
          this.queueSaveFailed.set(key, ref);
          console.warn("[thread-pause] saving a queue failed", error);
        },
      );
    }
    ```
    `queueChanged` calls `this.saveQueue(ref, messages)` instead of `store.writeQueue`. Resume's `writeQueue(key, [])` calls stay as they are.
  - **`flush()` tries failed writes again.** Replace the owner's `flush()` with:
    ```ts
    async flush(): Promise<void> {
      await this.resumeInProgress.catch(() => undefined);
      if (this.treesSaveFailed) void this.saveTrees();
      for (const [key, ref] of [...this.queueSaveFailed]) {
        if (this.treeOf(ref)) void this.saveQueue(ref, this.host.queueOf(ref));
        else this.queueSaveFailed.delete(key);
      }
      await this.store.flush();
    }
    ```
    `flushPersistence` already ends with `await this.threadPauses.flush()`, and main's quit flush already awaits `flushPersistence` within `QUIT_FLUSH_TIMEOUT_MS`. Leave `main.ts`'s flush as it is.
  - **A failed tree write keeps the app open on Pause and quit.** In `apps/desktop/electron/main.ts` `askToPauseThreads`, in the `catch`, after the `if (quitThreads === "done") return;` line and the log, add `void quittingStore.withError(error);` before `quittingStore.clearQuitWait();`. The app then shows the error and stays open (`quitThreads` goes back to `"idle"` as now), and the trees stay paused in memory. The Pause button already shows a rejected `pauseThread` through its action feedback.

### Regression tests

- [x] RF4.2 E2e, the reviewer's repro with the queue write held, in `apps/desktop/tests/core/thread-pause.spec.ts` test "quit now during the wait leaves the tree paused and cut off".
  - Replace the helpers `holdPauseSave` and `releasePauseSave` with one patch that can hold both kinds of write. Two separate `fs.open` patches would undo each other when the inner one restores the original.
    - `holdPauseWrites(rig, kinds: readonly ("tree" | "queue")[])` installs one `fs/promises.open` wrapper in main. A path matching `/thread-pauses\.json\..*\.tmp$/` is a `tree` write; a path matching `/thread-pause-queues[\\/].*\.json\..*\.tmp$/` is a `queue` write. For each kind in `kinds`, it holds the first matching `open` and sets `globalThis.pauseWriteHeld[kind] = true` and `globalThis.resumePauseWrite[kind]`. It puts the original `open` back once every kind in `kinds` has matched once.
    - `releasePauseWrite(rig, kind)` calls `resumePauseWrite[kind]?.()`.
    - `pauseWriteHeld(rig, kind)` returns `pauseWriteHeld[kind] === true`.
    - Use them in "pause and quit waits for the step, and the tree comes back paused with its queue" with `["tree"]`, with no other change to that test.
  - In "quit now during the wait leaves the tree paused and cut off", while A's reply is held and before the quit, send "before quit 3" in A's composer and expect it queued.
  - Call `holdPauseWrites(rig, ["tree", "queue"])`, then `askToQuit(rig)` (the prompt answers "Pause and quit"). Poll until the tree write is held. Expect `quit-wait-now` to be visible, start `exited = exitCodeOf(rig)`, note `clicked`, and click it. Then `releasePauseWrite(rig, "tree")`.
  - Poll until the queue write is held, and assert that the app is still running (`electronApp.evaluate(({ app }) => app.isReady())` is true). Then `releasePauseWrite(rig, "queue")`.
  - Keep the race of `exited` against 5 s from RF3.1 and the `Date.now() - clicked < 5_000` check.
  - After the relaunch, A's composer shows "before quit 3" as queued exactly once (`queued-composer-message` rows).
  - After "Resume", A's requests hold the cut-off note exactly once, then "before quit 3" exactly once.
  - In the `finally`, release both kinds, ignoring errors. The rest of the test is unchanged.
    It fails before the fix. The queue write is enqueued only after the tree write ends, and the flush does not wait for it. Either the app exits before the queue write is reached, and the poll fails, or it exits while that write is held. Then the relaunch shows no queued "before quit 3", as in the reviewer's repro `/tmp/thread-pause-review.q2nXfZ/round3/apps/desktop/tests/core/pause-review-quit-before-queue-save.spec.ts`, which saw a saved pause record and no queue file.

- [x] RF4.3 Unit, in `apps/desktop/tests/unit/thread-pause.spec.ts`.
  - Test "a pausing tree records which runs to continue and how", two new blocks, each with its own dir and owner:
    1. **The queue write starts with the pause.** R runs with one queued message. Wrap `store.writeQueue` with a spy that records the key and calls the original. Call `pause(R)` without awaiting, and assert at once that the spy recorded R's key. Then await it. It fails before the fix: `writeQueue` is called only after the tree write resolves.
    2. **A failed tree write rejects the pause and is tried again at the flush.** Wrap `store.saveTrees` so its first call rejects with `new Error("disk full")` and later calls go to the original. `pause(R)` rejects with `/The paused threads could not be saved: disk full/`. `host.requested` holds R and R's queue file exists. After `owner.flush()`, a new `ThreadPauseStore(dir).load()` returns R's tree. It fails before the fix: `pause(R)` resolves, and nothing tries the tree write again.
  - Test "a saved queue keeps its attachments and is never overwritten when bad", two new blocks: 3. **The store's flush waits for writes queued while it waits.** On a fresh store, call `const flushing = store.flush()`, then at once `store.writeQueue(key(R), [m])`. Await `flushing`, then read R's queue file: it holds `m`. It fails before the fix: `flush()` awaits only the chain it saw first, so it resolves before the write reaches the disk, and reading the file fails with ENOENT. 4. **A failed queue write is tried again at the flush.** Tree `R -> C`, R runs, and C has the queue `["retry me"]`. Wrap `store.writeQueue` so its first call for C's key rejects with `new Error("disk full")`. `pause(R)` resolves. After `owner.flush()`, C's queue file holds "retry me". It fails before the fix: nothing tries the write again.

- [x] RF4.4 Run every `Verified by` command in `openspec/changes/thread-pause/specs/`, `pnpm typecheck` and `pnpm format:check`. All pass. Commit and push after each fix that passes, with no rebase or force-push.

## jk merge alignment

The merge of `jk` (fe2d0332) brought jk's rule that a thread message shows only in the transcript. The user decided that a paused tree follows it. See design.md, section "jk merge alignment". The scenarios changed:

- one added, the driver scenario "Resume sends waiting thread messages with the note and queued messages after them";
- one renamed and reworded, "Messages to a paused tree wait out of sight or as queued, and arrive once on Resume";
- three reworded: "A saved queue keeps its attachments and is never overwritten when bad", "A crash during a pause keeps the queue and Resume delivers it once" and "Pause and quit waits for the step, and the tree comes back paused with its queue".
  Write each test change first and see it fail on fe2d0332, then fix the code. Use the command prefixes from round 1.

- [x] J1 Commit the openspec state the designer left staged, as its own commit "Restore the thread-pause change for the jk merge". It moves `openspec/changes/archive/2026-12-15-thread-pause` back to `openspec/changes/thread-pause` and removes `openspec/specs/thread-pause`. It also undoes the archive's sync into `openspec/specs/{app-quit,child-completion-notice,runtime-recovery,turn-slots}`, so every file under `openspec/specs/` equals `origin/jk` (`git diff origin/jk -- openspec/specs` prints nothing). It also carries the designer's unstaged edits under `openspec/changes/thread-pause/`. Do not run `openspec archive` again; the lead archives at the end.

- [x] J2 Driver: Resume puts waiting thread messages right after the note. In `packages/pi-sdk-driver/src/session-supervisor.ts` `resumeAfterPause`, after `this.abortQueuedStartWait(record)` and before `record.handQueueOnRunStart` is set, add one queue step:

  ```ts
  await this.queueStep(record, async (session) => {
    const waiting = record.queuedMessages.filter(
      (message) => message.threadMessage && !record.startedQueuedMessageIds.has(message.id),
    );
    record.queuedMessages = record.queuedMessages.filter((message) => !waiting.includes(message));
    await this.holdForNextRun(record, session, waiting);
  });
  ```

  The rest of `resumeAfterPause` is unchanged: the note starts the run, and pi's `_prepareRun` puts the held messages right after it, and `handQueueOnRunStart` hands the remaining follow-ups to pi. Test: add "resume sends waiting thread messages with the note and queued messages after them" to `packages/pi-sdk-driver/test/thread-pause.test.mts`, as the scenario says. Set the queue with `replaceQueuedMessages` while the session is paused, using `ThreadMessageDetails` for T1 and T2 as `thread-messages.test.mts` builds them. Read the requests from the scripted `streamFunction`. A request's user messages include custom messages converted by pi; match by text. If the test passes before the change, keep the change anyway, because the hand-over at `agent_start` races pi's first steering poll (design.md, "Why three scenarios failed").

- [x] J3 Owner: save held thread messages with the queue. In `apps/desktop/electron/thread-pause/pause-owner.ts`:
  - Add `heldThreadMessagesOf(ref: ThreadRef): readonly SessionQueuedMessage[]` to `ThreadPauseHost`. `app-store.ts` wires it to `this.sessionState.heldThreadMessagesBySession.get(sessionKey(ref)) ?? []`.
  - Add `private savedQueueOf(ref): QueuedComposerMessage[]`. It returns the held messages as `QueuedComposerMessage` (`mode: "steer"`, `attachments: []`, and the other fields copied), then `host.queueOf(ref)`, skipping any message whose `threadMessage.id` is already in the list.
  - Every place that saves a queue uses `savedQueueOf(ref)`: the initial saves in `pause()`, `queueChanged`, and the retry in `flush()`. Change `queueChanged(ref, messages)` to `queueChanged(ref)`. The `unhanded` check uses `this.host.queueOf(ref).length === 0` in place of the `messages` argument.
  - In `app-store.ts`, `updateQueuedComposerMessages` calls `threadPauses.queueChanged(sessionRef)` after it updates the map, not before. `updateHeldThreadMessages` also calls it after it updates the map.
    Test: in `apps/desktop/tests/unit/thread-pause.spec.ts` "a saved queue keeps its attachments and is never overwritten when bad", give the fake host a `held` map. Before `pause()`, set T's held list to the thread message "fourth". The saved file must then list "fourth" before "second" and "third", once each. Also call `queueChanged` with "fourth" in both the held list and the queue, and the file must still list it once.

- [x] J4 Crash in a paused tree keeps held thread messages. In `app-store.ts` `onProcessLost`, for `cause !== "stop"`, before `this.threadPauses.processLost(refs)`, take each ref with `this.threadPauses.isPaused(ref)` true. Move its `heldThreadMessagesBySession` entry into the front of its `queuedComposerMessagesBySession` list as `QueuedComposerMessage`s (`mode: "steer"`, `attachments: []`), skipping a message whose `threadMessage.id` is already in the queue. Then delete the held entry and call `threadPauses.queueChanged(ref)`. The existing `if (!this.threadPauses.isPaused(sessionRef)) this.moveQueuedMessagesToDraft(sessionRef);` stays. The check is the e2e scenario "a crash during a pause keeps the queue and Resume delivers it once" (J6).

- [x] J5 Decoder accepts jk's fields. In `apps/desktop/electron/thread-pause/pause-store.ts`:
  - `decodeQueueFile` adds `"literal"` to the message's known keys. When present it must be a boolean (else fail), and it is kept as it is.
  - `decodeThreadMessage` checks the keys `id, kind, senderWorkspaceId, senderSessionId, project, title, status, appSender`. `id` and `kind` are required. The other string fields are optional, but a field that is present must be a non-empty string.
  - `appSender` is optional. When present it must be `{kind:"pi-gui"}` or `{kind:"workflow", parentTask, subtask?}`, with exactly those keys and non-empty strings.
  - Return the same object shape that `readThreadMessageDetails` in `packages/session-driver/src/thread-message.ts` returns, so a round trip is exact.
    Test: the unit scenario's "first" message marked `literal: true`, and its "third" message with `appSender: { kind: "workflow", parentTask: "TASK-1" }` and no sender ids, both round-trip exactly. Before the fix, the load reports a queue error.

- [x] J6 E2e, in `apps/desktop/tests/core/thread-pause.spec.ts`:
  - Add `expectNoQueuedRows(rig, ref)`, which selects `ref` and expects `queued-composer-message` to have count 0, and `expectThreadMessageRow(rig, ref, preview)`, which expects exactly one `thread-message-row` whose `thread-message-preview` has text `preview`. Use them in place of `expectQueued` for every thread message.
  - Rename the test "messages to a paused tree wait in the queue and arrive once on Resume" to "messages to a paused tree wait out of sight or as queued, and arrive once on Resume", and rewrite it as the scenario says. B also sends "agent note A1" to A. Check C's first request after Resume by finding the first request for C after the Resume click and reading its last three user messages.
  - Rewrite the crash and Pause-and-quit tests as their scenarios say.
    The three scenario commands pass.

- [x] J7 Run every `Verified by` command in `openspec/changes/thread-pause/specs/`. Also run jk's checks that touch the same paths, with the commands in `openspec/specs/thread-message-rows/spec.md` ("a thread message never shows in the queued list or the composer"), `openspec/specs/runtime-recovery/spec.md` (the three "A thread message waiting at a crash ..." scenarios) and `openspec/specs/thread-messages/spec.md` ("a thread message a stopped run did not take reaches the next run", "a running thread takes thread messages as steer and follow-up, each once"), plus `pnpm typecheck` and `pnpm format:check`. All pass. Commit and push after each task that passes, with no rebase or force-push.

## Review fix round A1

Review of the jk alignment, at 1ccb17c1. Write each regression assertion first, run it on 1ccb17c1 and see it fail, then fix the code. Use the command prefixes from round 1. Only the crash scenario's text changes (A1.4). Every `Verified by` command stays the same.

- [x] A1.1 (finding 1, rule 1: a queue replacement brings back a thread message already handed to pi's nextTurn list) Close the class in the driver: nothing that has gone to pi's nextTurn list, or is already in the session, can come back into the queue.
  - In `packages/pi-sdk-driver/src/session-supervisor.ts` `holdForNextRun`, right after `record.heldThreadMessages.push(message)`, add `record.startedQueuedMessageIds.add(message.id)`. This covers both Resume (J2) and jk's Stop path, which have the same race.
  - Add a module function `takenThreadMessage(record, session, message): boolean`. It returns true when `message.threadMessage` is set and either `record.heldThreadMessages` holds a message with the same `threadMessage.id`, or `sessionHasThreadMessage(session, message.threadMessage.id)` is true.
  - In `replaceQueuedMessages`, extend the existing filter to `messages.filter((message) => !record.startedQueuedMessageIds.has(message.id) && !takenThreadMessage(record, session, message))`.
  - Regression test: in `packages/pi-sdk-driver/test/thread-pause.test.mts`, test "resume sends waiting thread messages with the note and queued messages after them".
    - Give the fixture an extension whose `before_agent_start` handler waits on a held gate on the run that the Resume note starts. The reviewer's `/tmp/thread-pause-alignment-review.INn4G0/packages/pi-sdk-driver/test/pause-review-resume-race.mts` counts starts and holds the second.
    - While Resume is held there, call `replaceQueuedMessages(ref, <the queue as set before Resume, plus a new user follow-up "u2">)`, then release the gate.
    - The test's existing checks (each text exactly once, T1 and T2 right after the note) must hold, and "u2" must appear exactly once in the last request after "s1".
    - It fails on 1ccb17c1: the repro's first resumed request ended with `[note, A, A]`.

- [x] A1.2 (finding 2, rule 1: the saved queue decoder accepts thread message details that the shared reader rejects) In `apps/desktop/electron/thread-pause/pause-store.ts`, replace `decodeThreadMessage` and `decodeAppSender` with one rule: the shared reader must give back exactly the saved object.

  ```ts
  const THREAD_MESSAGE_KEYS = [
    "id",
    "kind",
    "senderWorkspaceId",
    "senderSessionId",
    "project",
    "title",
    "status",
    "appSender",
  ] as const satisfies readonly (keyof ThreadMessageDetails)[];
  // Fails typecheck when ThreadMessageDetails gains a field this list does not name.
  const threadMessageKeysComplete: Exclude<
    keyof ThreadMessageDetails,
    (typeof THREAD_MESSAGE_KEYS)[number]
  > extends never
    ? true
    : never = true;

  function decodeThreadMessage(value: unknown, path: string): ThreadMessageDetails {
    if (!isRecord(value)) fail(`${path} must be an object`);
    exactKeys(value, THREAD_MESSAGE_KEYS, path);
    const details = readThreadMessageDetails(value);
    if (!details || !isDeepStrictEqual(details, value)) {
      fail(`${path} is not a valid thread message`);
    }
    return details;
  }
  ```
  - `readThreadMessageDetails` comes from `@pi-gui/session-driver`, and `isDeepStrictEqual` from `node:util`.
  - The equality check makes the reader the only schema. A field it drops or changes, for example a non-string title, an empty project on an app message, or an extra key inside `appSender`, makes the file not decode.
  - Use `void threadMessageKeysComplete;` if lint flags it as unused.
  - Regression test: in `apps/desktop/tests/unit/thread-pause.spec.ts`, test "a saved queue keeps its attachments and is never overwritten when bad", add a block with two bad queue files, each on its own thread of a saved tree.
    - The first thread message has `kind: "message"` and no sender ids and no project.
    - The second has `appSender: { kind: "pi-gui" }` and only `senderWorkspaceId`.
    - A new owner's `load()` reports a queue error for each, Resume of their tree rejects naming the file, and both files' bytes are unchanged.
    - It fails on 1ccb17c1: both load as valid (the reviewer's `pause-review-decoder.spec.ts`, test "queue rejects incomplete non-app sender details and app sender with one id").

- [x] A1.3 (finding 3, rule 1: the decoder rejects a valid phone message) In the same file, make the queue contract's own field list the schema. Replace the hand-written key list and body of `decodeQueueFile`'s message decoding with a decoder map that typecheck forces to cover every field of `QueuedComposerMessage`:

  ```ts
  type FieldDecoders = {
    [K in keyof QueuedComposerMessage]-?: (
      value: unknown,
      path: string,
    ) => QueuedComposerMessage[K];
  };
  const QUEUED_MESSAGE_FIELDS: FieldDecoders = {
    id: (value, path) => text(value, path),
    mode: (value, path) =>
      value === "steer" || value === "followUp" ? value : fail(`${path} is not valid`),
    text: (value, path) => (typeof value === "string" ? value : fail(`${path} must be a string`)),
    attachments: (value) => decodeAttachments(value),
    threadMessage: (value, path) =>
      value === undefined ? undefined : decodeThreadMessage(value, path),
    literal: (value, path) =>
      value === undefined || typeof value === "boolean" ? value : fail(`${path} must be a boolean`),
    sentFrom: (value, path) =>
      value === undefined || value === "phone" ? value : fail(`${path} is not valid`),
    createdAt: (value, path) => text(value, path),
    updatedAt: (value, path) => text(value, path),
  };
  ```
  - For each message, call `exactKeys(entry, Object.keys(QUEUED_MESSAGE_FIELDS), path)`.
  - Then build the message from every field whose decoded value is not `undefined`, in the map's order, with each field decoded at `${path}.${key}`.
  - A new field in the contract then fails typecheck until the map decodes it, so the decoder cannot drift from jk again. Unknown keys are still rejected.
  - Regression test: in the same unit test, the saved round trip gets a fourth queued message with `sentFrom: "phone"`, which must come back equal. Also add one bad file with `sentFrom: "laptop"`, which must be a queue error with its bytes unchanged.
  - It fails on 1ccb17c1 with `messages[0].sentFrom is not a known field` (the reviewer's "a valid queued phone message survives the paused-store round trip").

- [x] A1.4 (finding 4, rule 3: the crash check never exercises a Stop-held thread message) **Contract change.** The scenario "A crash during a pause keeps the queue and Resume delivers it once" is reworded in `specs/thread-pause/spec.md`. Commit that spec edit with this task. The lead records it with `amend_contract` after the push.
  - In `apps/desktop/tests/core/thread-pause.spec.ts`, rewrite that test to the new scenario text, taking the steps from the reviewer's `/tmp/thread-pause-alignment-review.INn4G0/apps/desktop/tests/core/pause-review-held-crash.spec.ts`.
    - While C's held reply runs, B sends "held C 4" to C. The user clicks "Stop run" in C, and C's hold is then released.
    - Then A is paused, B sends "queued C 5" to C, the user sends "queued 9" in A, and the crash follows.
  - A's run is still running when C is stopped, so A gets the child completion notice for C ("Run ended: stopped") as a thread message. On Resume it rides in A's first request after the cut-off note (J2). Script A's replies by checking whether the request contains the cut-off note, not by its last user message.
  - It fails when `keepHeldThreadMessagesQueued` is removed: "held C 4" is lost after the crash, as the reviewer showed. Check that by removing the call once, seeing the test fail, and putting it back.

- [x] A1.5 Run every `Verified by` command in `openspec/changes/thread-pause/specs/`, the jk thread-message checks listed in J7, `pnpm typecheck` and `pnpm format:check`. All pass. Commit and push after each task that passes, with no rebase or force-push.

### Every thread of a paused tree shows its pause state (user decision, contract change)

The user decided that every thread of a pausing or paused tree shows a pause state, as in their decision 5. Before this, only the top-level thread and the listed threads did: those running at the pause, or starting during it. The contract changes:

- a new requirement, "Every thread of a pausing or paused tree shows its pause state", with its unit scenario;
- the scenarios "A parent and its child pause together and resume together", "Messages to a paused tree wait out of sight or as queued, and arrive once on Resume" and "A crash during a pause keeps the queue and Resume delivers it once" are extended;
- the "Pause all and Resume all" requirement now says what the banner counts.
  The listed threads stay as they are internally. They decide only what Resume continues and which note it sends, never what is shown.

- [x] A1.6 Owner views come from tree membership. In `apps/desktop/electron/thread-pause/pause-owner.ts`:
  - In `viewOf(ref)`, remove the line `if (!isRoot && !tree.threads.has(sessionKey(ref))) return undefined;`. `treeOf(ref)` already finds a tree only for a thread whose top-level thread, through the current links (`pauseRootOf`), has one, so every member gets a view.
  - The rest stays. The top-level thread is `pausing` while `isTreeRunning(tree)`, else `paused`. Another member is `pausing` while it runs itself, else `paused`, with `root: tree.root`.
  - In `projection()`, iterate `this.threadsOf(tree)` instead of `[tree.root, ...listed refs]`. `threadsOf` is the topology tree plus listed threads no longer linked, with the root first.
  - `pausedCount()` is unchanged: it counts top-level threads whose tree has no running thread.
  - Nothing in Resume changes: it continues the listed threads and prepares listed threads and threads with a queue (RF1.4).
  - Regression test: add "idle threads of a paused tree show Paused at once and the top-level thread waits for all" to `apps/desktop/tests/unit/thread-pause.spec.ts`, as the scenario says, using the fake host with `childLinks` R->C1, R->C2, C1->G1 (and C2->G2 added later). It fails on 335db0a1: `viewOf(C2)` and `viewOf(G1)` are undefined.

- [x] A1.7 E2e, in `apps/desktop/tests/core/thread-pause.spec.ts`. Change the three tests to their new scenario text:
  - "a parent and its child pause together and resume together": release C's and G's held replies first, then check that C's and G's rows have `user-paused` while A's row still has `pausing`. Then release A's reply.
  - "messages to a paused tree wait out of sight or as queued, and arrive once on Resume": after G's reply is released, G's row has `user-paused` while A's row has `pausing`. With G selected, the header chip (`thread-pause`) reads "Paused", the `thread-pause-root` link has A's title, and there is no `thread-pause-button`, `thread-stop-now` or `thread-resume`. After Resume, none of A's, C's or G's rows has `data-sidebar-indicator` `pausing` or `user-paused`.
  - "a crash during a pause keeps the queue and Resume delivers it once": the variant at `/tmp/tp-a14-variant.ts` is the base. Right after the Pause click, C's row has `user-paused` and C's header shows "Paused" with A's title as the link.
    The messages and crash tests fail on 335db0a1 (G and C show no pause state). The parent/child steps check the existing rule for running members, and pass before and after.

- [x] A1.8 Run every `Verified by` command in `openspec/changes/thread-pause/specs/`, `pnpm typecheck` and `pnpm format:check`. All pass. Commit the spec edits with A1.6, and push. The lead then runs `amend_contract`.
