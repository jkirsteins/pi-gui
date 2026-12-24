## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and test ids. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Levels and settings (Decisions 1, 2, 3, 8, 13)

- [x] 1.1 Write the tests "readings move the level between normal, low and critical with a 2 GB margin" and "saved turn settings without the disk fields load with the disk pause on" in the new file `apps/desktop/tests/unit/disk-space.spec.ts`. Run both `Verified by` commands and see them fail.
- [x] 1.2 Add the three settings to `TurnSlotSettings`, its defaults, `validateTurnSlotSettings`, `toTurnSlotSettings`, the strict decoder key list and `request-validation.ts` (Decision 8).
- [x] 1.3 Add `apps/desktop/electron/turn-gate/disk-monitor.ts` (Decisions 1 and 2) and `apps/desktop/contracts/disk-space.ts` (Decision 3). Wire the monitor in `app-store.ts`, `diskSampleMs` in `main.ts`, `diskSpace` in the state, and the `feedDiskFree` test hook (Decision 13).
- [x] 1.4 Run both `Verified by` commands and see them pass. Commit and push.

## 2. The turn gate and user messages (Decisions 4 and 5)

- [x] 2.1 Write the test "the low disk level holds low-priority starts and the critical level holds every start" in `apps/desktop/tests/unit/turn-gate.spec.ts`. See it fail.
- [x] 2.2 Add `setDiskLevel`, the `forced` flag and the two disk reasons to `TurnGate`, and wire the monitor to it (Decision 4).
- [x] 2.3 Queue a user message at the critical level in `app-store-composer.ts` (Decision 5).
- [x] 2.4 Run the `Verified by` command and the whole `turn-gate.spec.ts` unit file, and see them pass. Commit and push.

## 3. Stop and continue at the critical level (Decision 6)

- [x] 3.1 Write the test "a critical disk level stops every running tree and later continues only the trees it paused" in `apps/desktop/tests/unit/thread-pause.spec.ts`. See it fail.
- [x] 3.2 Add the tree cause, the saved `cause` field, `setDiskCritical`, `continueDiskTrees` and `DISK_NOTE` to the pause owner and store, and call `setDiskCritical` from the app store.
- [x] 3.3 Run the `Verified by` command and the whole `thread-pause.spec.ts` unit file, and see them pass. Commit and push.

## 4. Desktop display (Decisions 9 and 10)

- [x] 4.1 Write the tests "a full disk stops a running turn, holds new messages, and both go on when space returns", "low disk pauses a scheduled run and the banner shows in every view" and "the disk settings default, refuse a bad value and survive a restart" in the new file `apps/desktop/tests/core/disk-space.spec.ts`. Reuse the rig, held replies, `feedLoad`-style hook call and scheduled-task firing of `apps/desktop/tests/core/turn-gate.spec.ts`. See them fail.
- [x] 4.2 Add the chip texts, sidebar marks and titles, the disk-tree pause header, the Settings "Disk space" group and the banner (Decisions 8, 9 and 10). Add the new strings to `apps/desktop/src/i18n/messages/en.ts`.
- [x] 4.3 Run the three `Verified by` commands and see them pass. Commit and push after each one that passes.

## 5. The new thread wait (Decision 7)

- [x] 5.1 Write the test "a worktree start waits for disk space and goes on when space returns" in `apps/desktop/tests/core/disk-space.spec.ts`. See it fail.
- [x] 5.2 Add the `disk` step and `waitForDiskSpace` (Decision 7).
- [x] 5.3 Run the `Verified by` command and `apps/desktop/tests/core/new-thread-start.spec.ts`, and see them pass. Commit and push.

## 6. Failure summary on the desktop (Decision 12)

- [x] 6.1 Write the test "a failed worktree start shows the real error line above the raw error" in `apps/desktop/tests/core/new-thread-start.spec.ts`. See it fail.
- [x] 6.2 Add `apps/desktop/contracts/failure-summary.ts` and the summary and raw error in `thread-start-surface.tsx`, with styles.
- [x] 6.3 Run the `Verified by` command and the whole `new-thread-start.spec.ts` file, and see them pass. Commit and push.

## 7. The phone (Decision 11)

- [x] 7.1 Write the tests "the disk line goes to the phone first and clears" and "failed setup steps project their summary and their raw error" in `apps/desktop/tests/unit/phone-view.spec.ts`. See them fail.
- [x] 7.2 Put the disk line first in `projectLimits`. Add `ToolCall.error` to the protocol crate, regenerate its TS and Swift types, and project the failed step's label and raw error.
- [x] 7.3 Run both `Verified by` commands, `phone-view.spec.ts`, `phone-projection.spec.ts`, `node --test scripts/remote-protocol-types.test.mjs` and `cargo test --locked -p pi-remote-protocol`, and see them pass. Commit and push.
- [x] 7.4 Write `testFailedStepOpensTheFullError` in `apps/ios/PiUITests/DemoTests+Transcript.swift`. See it fail.
- [x] 7.5 Add `ToolRowView.detail` in the core, regenerate its view types, add the demo error, and make the failed row with a detail open the `failed-step-detail` sheet in `ToolGroupView.swift`.
- [x] 7.6 Run the `Verified by` command, `cargo test --locked -p pi-remote-core`, `pnpm check:ios`, and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testToolCallsFold`, and see them pass. Commit and push.

## 8. Close

- [x] 8.1 Run every `Verified by` command of both spec files once more, and the baseline checks of `docs/ci-baseline.md`.
- [x] 8.2 Look at the banner at the low and the critical level, and at a failed start, in screenshots from the e2e runs, in light and dark mode.
- [x] 8.3 Review the diff for unused code and duplicate paths, simplify, and rerun the affected checks. Commit and push.

## Review fix round 1

All seven BLOCKING findings are accepted. I checked each one in the code, and I ran the reviewer's scratch probes: `node "$TMPDIR/pi-241-resume.DaI2lw/repro.mjs"` printed `automatic resume started while critical: [ true ]` and `stops after another reading at the same critical level: [ 'A', 'A', 'B' ]`. The summary decoder printed `unexpected end of hex escape`. No scenario text and no `Verified by` command changes. Each fix adds a regression test that fails before the fix. Work through the tasks in order, and commit and push after each one passes.

- [x] R1.1 (rule 3, the timer is never exercised). In `apps/desktop/tests/unit/disk-space.spec.ts`, test "readings move the level between normal, low and critical with a 2 GB margin":
  - Add `const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));`.
  - After `monitor.configure(...)`, replace `await monitor.sample();` with `await flush();`. Then assert `expect(reads).toBe(3)` (the read at once), `expect(monitor.freeBytes()).toBe(60 * GB)` and `expect(intervals.map((i) => i.ms)).toEqual([5000])`.
  - In the `steps` loop, replace `await monitor.sample();` with `intervals[0]!.callback(); await flush();`. Keep every other assertion.
  - Proof: on a copy whose interval callback is `() => {}`, the test fails at the second step (level stays `normal`, expected `low`). Without this change it passes.
- [x] R1.2 (rule 2, the critical stop repeats at the same level). In `apps/desktop/electron/thread-pause/pause-owner.ts`, `setDiskCritical(critical)`: keep `const was = this.diskCritical;` before `this.diskCritical = critical;`. When `critical` is true and `was` is true, return without pausing or stopping. A false value still calls `continueDiskTrees()` every time.
  - Test: add `test("a second critical reading does not stop a thread the user resumed anyway", ...)` to `apps/desktop/tests/unit/thread-pause.spec.ts`. Use `FakeHost`, top-level A running, `await owner.setDiskCritical(true)` (A is stopped once), take A out of `host.running`, `await owner.resume(ref("A"))`, add A to `host.running` again, then `await owner.setDiskCritical(true)`. Expect `host.stopped.map((s) => s.id)` to equal `["A"]`. Before the fix it is `["A", "A"]`.
- [x] R1.3 (rule 1, an automatic continue starts during a new critical hold, and rule 2, the same race after the resumes start). In `pause-owner.ts`:
  - `resume(root: ThreadRef, options: { readonly automatic?: boolean } = {})` passes `options` to `resumeNow(root, options)`. `continueDiskTrees` calls `this.resume(tree.root, { automatic: true })`.
  - In `resumeNow`, right after `tree.resuming = true;`, set `tree.stopping = false;`.
  - Before each `await this.host.resumeAfterPause(...)` in the loop, and once right after the `prepareSession` loop: if `options.automatic === true && this.diskCritical`, set `interrupted = true` and break out of the loop. A new `let interrupted = false;` sits next to `firstError`.
  - Change the branch test from `if (firstError === undefined)` to `if (firstError === undefined && !interrupted && !tree.stopping)`, and check `tree.stopping` once more right before `this.trees.delete(sessionKey(root))`. When that last check is true, skip the delete and run the keep path below instead.
  - In the keep path (the existing `else` branch, and the late `tree.stopping` case), also call `this.saveQueue(ref, this.savedQueueOf(ref))` for every thread of `threads` whose queue file was cleared. That is, the threads handled before the late check. Keep `tree.resuming = false;` and the `requestPause` of the threads that did resume.
  - Do not throw when `interrupted` is true. The tree stays paused with the cause `"disk"`, and the next non-critical level continues it.
  - Test: add `test("an automatic continue that meets a new critical level leaves the tree paused", ...)` to `thread-pause.spec.ts`. It has two parts:
    1. Disk tree A, created as in the existing disk test (critical, A stopped, A no longer running). Give `FakeHost.prepareSession` a deferred that the test holds. Call `owner.setDiskCritical(false)` without awaiting. While prepare is held, `await owner.setDiskCritical(true)`, then release the prepare and await the owner's work (`await owner.flush()`). Expect `host.resumed` to be empty, and `owner.viewOf(ref("A"))` to be paused. Then `await owner.setDiskCritical(false); await owner.flush();` and expect `host.resumed` to equal `[{ id: "A", text: DISK_NOTE.text }]`.
    2. In a new owner and `FakeHost`, disk tree B, made the same way. Make `resumeAfterPause` for B add B to `host.running` and call `void owner.setDiskCritical(true)` before it resolves. After `setDiskCritical(false)` and `flush()`, expect `owner.isPaused(ref("B"))` to be true. Use `expect.poll` until `host.stopped` holds B.
    Before the fix, the first part records a resume of A while critical, and the second part deletes B's tree.
- [x] R1.4 (rule 2, a saved disk pause never continues after a restart). In `apps/desktop/electron/application/app-store.ts`:
  - Remove the `this.settleDiskTrees();` call from `restorePersistedUiState`.
  - Call `this.settleDiskTrees();` in `initializeInternal()` right after `this.tickWorkflowsInBackground();`. By then the pause file is loaded and the workspaces are in the state.
  - With R1.2 in place, `settleDiskTrees` stays as it is: it samples once outside test mode, then calls `setDiskCritical(level === "critical")`.
  - Test: add `test("a disk-paused thread continues after a restart when the disk is fine", ...)` to `apps/desktop/tests/core/disk-space.spec.ts`. Thread A's model reply with one tool call is held. Feed 8 GB, wait for A's sidebar row to have `data-sidebar-indicator="paused"`, then `rig.relaunch()`. After the restart, with no reading fed, A's next request holds "Resumed after the disk was almost full: the current step was stopped before it finished." exactly once, and A gets its reply. Before the fix, A gets no request within 10 seconds.
- [x] R1.5 (rule 2, the banner text goes stale). In `app-store.ts`:
  - `onDiskChange` stops writing `this.state.diskSpace`. It keeps the waiter release, `turnGate.setDiskLevel(level)` and `threadPauses.setDiskCritical(...)`, and then calls `this.emit()`.
  - Add `private withDiskSpace(input: DesktopAppState): DesktopAppState` and apply it in `emit()` next to `withThreadPause`. It builds `diskSpace` from `this.diskMonitor.level()`, `this.diskMonitor.freeBytes()` and `input.turnSlotSettings`, with the same rule as `onDiskChange` today. It returns `input` unchanged when the level is normal and `input.diskSpace` is undefined. It returns `input` with `diskSpace` removed when the level is normal. It keeps the old object when level, `freeBytes` and `resumeAtGb` are all equal.
  - Test: add `test("the disk banner follows new readings and new marks", ...)` to `disk-space.spec.ts`. Feed 40 GB, and see the title "Low disk space: 40 GB free". Feed 45 GB, and within 5 seconds the title reads "Low disk space: 45 GB free". Open Settings, then "Agent turns", and enter 55 in "Low disk space below". The detail then reads "Scheduled runs, reviewers and babysitters wait until 57 GB is free.". Before the fix, the title stays at 40 GB and the detail at 52 GB.
- [x] R1.6 (rule 2, a start's first message starts a turn under a critical hold). Part (b) of the finding is accepted. Part (a) is refuted, see below.
  - Add to `WorkspaceOwnerHost` (`apps/desktop/electron/workspace/app-store-workspace.ts`) `submitComposerToSession(sessionRef: SessionRef, text: string, attachments: readonly ComposerAttachment[], options: { readonly startedBy: "user"; readonly allowCommands: false }): Promise<DesktopAppState>;`. Wire it in `app-store.ts` next to `sendMessageToSession`, to `this.conversationOwner.submitComposerToSession(...)`.
  - In `beginThreadStart` (`app-store-worktree.ts`), inside `if (prompt || attachments.length > 0)`: when `store.diskLevel() === "critical"` and `parseShellCommand(prompt) === undefined`, `await store.submitComposerToSession(session.ref, prompt, attachments, { startedBy: "user", allowCommands: false })` instead of the `sendMessageToSession` promise. The composer queues it (Decision 5), and the gate holds it with `"disk-critical"`. Wrap the call in the same `catch` that calls `store.withError`. Everything else stays: the auto title, the hand-over and the removal.
  - Test: add `test("a start whose disk turns critical during setup queues its first message", ...)` to `disk-space.spec.ts`. Start the rig with `PI_APP_TEST_RUNTIME_START_GATE` as `new-thread-start.spec.ts` does, and create the gate file. Start a Local thread with "Say hello", and wait until the step "Starting pi" has `data-state="running"`. Feed 8 GB, then remove the gate file. The thread opens, its view shows "Say hello" as a `queued-composer-message` row, its header shows "Paused - disk almost full", and the model gets no request that holds "Say hello" within 3 seconds. After 60 GB is fed, exactly one request holds "Say hello", and the thread gets its reply. Before the fix, "Say hello" reaches the model at once.
- [x] R1.7 (rule 1, a cut summary splits a character). In `apps/desktop/contracts/failure-summary.ts`, cut by code points: `const chars = Array.from(pick); return chars.length > FAILURE_SUMMARY_MAX_CHARS ? `${chars.slice(0, FAILURE_SUMMARY_MAX_CHARS - 3).join("")}...` : pick;`.
  - Test: add `test("a cut failure summary keeps whole characters", ...)` to `apps/desktop/tests/unit/phone-view.spec.ts`. Project a failed Worktree start whose error is `"x".repeat(196) + "\u{1F600}".repeat(10)`. Expect the failed entry's text to equal `"Creating worktree failed. " + "x".repeat(196) + "\u{1F600}" + "..."`, and expect `/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u` not to match it. Run the text through `JSON.stringify` and back. Before the fix the text ends with a lone `\uD83D`.
- [x] R1.8 Run every `Verified by` command of both spec files, the new regression tests, the whole `thread-pause.spec.ts`, `turn-gate.spec.ts`, `disk-space.spec.ts` (unit and core) and `new-thread-start.spec.ts` files. Commit and push.

Refuted:

- Finding 5, part (a), `planWorktreeOptions` makes a folder before the wait. No blocking rule fits: rule 2 needs a material consequence. The critical level means less than 10 GB free. Making one empty folder needs a few KB, so `mkdir` can fail with ENOSPC only when the disk is at about 0 bytes. Then the start ends failed, and its summary reads "Disk full: free up space on your Mac." (failure-summary, Decision 12). The user gets a clear message, nothing runs, and no worktree is made.

Not acted on (NOTEs): the iOS row uses a tap gesture plus a button trait instead of a `Button`, and the e2e does not check that the note comes before the queued message in the first resumed request. Neither is blocking.

## Review fix round 2

All three findings are accepted. I ran the reviewer's probes on the current branch (5941593b5). `node "$TMPDIR/pi-241-worktree.wf0J0B/repro.mjs"` printed `critical start rejected; waited: false start records: 0 error: ENOSPC` and `direct shell dispatch under: critical`. `node "$TMPDIR/pi-241-resume.DaI2lw/round1-dispatch-repro.mjs"` printed `automatic resume started while critical: [ true ]` and `pause erased: true`. No scenario text and no `Verified by` command changes. Each fix adds a regression test that fails before the fix. Work through the tasks in order, and commit and push after each one passes.

- [x] R2.1 (rule 2, finding 5(a): a critical start writes to the disk before it waits, and on a full disk it is lost). The user decided this must be fixed. Fix it by removing the write, not by moving it: `createWorktree` in `apps/desktop/electron/platform/worktrees/worktree-manager.ts` (line 174) already makes the parent folder inside the "Creating worktree" step.
  - In `apps/desktop/electron/workspace/app-store-worktree.ts`, add:

    ```ts
    /** The path with its longest existing prefix made canonical; it creates nothing. */
    async function canonicalPlannedPath(path: string): Promise<string> {
      const missing: string[] = [];
      let existing = path;
      for (;;) {
        try {
          return join(await realpath(existing), ...[...missing].reverse());
        } catch (error) {
          const parent = dirname(existing);
          if ((error as NodeJS.ErrnoException).code !== "ENOENT" || parent === existing) throw error;
          missing.push(basename(existing));
          existing = parent;
        }
      }
    }
    ```

  - `planWorktreeOptions` then becomes `const options = buildWorktreeOptions(...); return { ...options, path: await canonicalPlannedPath(options.path) };`. Remove its `mkdir` call. Remove the `mkdir` import if nothing else in the file uses it. The workspace id stays the same path: new folders have no symlinks, so the realpath after `createWorktree` equals this path.
  - Test: add `test("a critical start creates no folder before it waits for disk space", ...)` to `apps/desktop/tests/unit/thread-start.spec.ts`. In `makeHost`, add the options `diskLevel?: () => "normal" | "low" | "critical"` and `waitForDiskSpace?: () => Promise<void>`, with the defaults `() => "normal"` and `async () => undefined`. In the test, use `diskLevel: () => level` with `level = "critical"`, and a `waitForDiskSpace` that returns a deferred the test holds. Call `beginThreadStart(host, input({ environment: "worktree" }))` and await it. Expect it to resolve, the stored record's steps to be exactly one step `{ id: "disk", state: "running" }`, its `workspaceId` to start with `worktreeRoot + "/"`, and `await readdir(worktreeRoot)` to be `[]`. Then set `level = "normal"`, release the deferred, and await the start's `done`. Expect `created[0].path` to equal the record's `workspaceId`. Before the fix, `readdir(worktreeRoot)` holds the repo folder that `mkdir` made.
- [x] R2.2 (rule 1, finding 2: a critical level during a resume's dispatch erases the pause). The fix makes the critical change see resuming trees. It also makes a run that starts later in a disk tree at the critical level stop at once.
  - In `apps/desktop/electron/thread-pause/pause-owner.ts`, `setDiskCritical`, on the change into critical: before building `stopping`, run `for (const tree of this.trees.values()) if (tree.resuming) tree.stopping = true;`.
  - In `resumeNow`:
    - The loop guard `if (gaveWay())` becomes `if (gaveWay() || tree.stopping)`.
    - Right after the loop, add `if (gaveWay()) interrupted = true;`. The branch test `firstError === undefined && !interrupted && !tree.stopping` stays as it is.
    - In the keep path (`else` branch), replace `await this.requestPause(ref);` for each resumed thread with `await this.holdResumed(ref);`.
  - Add:

    ```ts
    /** A resumed thread of a tree that stays paused: stopped at once while critical, else paused after its step. */
    private async holdResumed(ref: ThreadRef): Promise<void> {
      if (!this.diskCritical) return this.requestPause(ref);
      if (this.host.isRunning(ref)) await this.host.stopRun(ref).catch((error: unknown) => {
        console.warn("[thread-pause] stopping a resumed thread failed", error);
      });
    }
    ```

  - In `runStarted`, after the `if (!tree || tree.resuming) return;` line and the listing code, replace `this.requestPause(ref).catch(() => undefined);` with:

    ```ts
    if (this.diskCritical && tree.cause === "disk") {
      tree.threads.get(key)!.cut = true;
      this.host.stopRun(ref).catch(() => undefined);
    } else {
      this.requestPause(ref).catch(() => undefined);
    }
    ```

    This covers a run whose start event arrives after the keep path set `tree.resuming = false`. A user's Resume anyway is not affected, because its runs start while `tree.resuming` is true, and a resume that succeeds deletes the tree.
  - Test: add `test("a critical level that arrives while a continue is dispatched keeps the tree paused and stops the run", ...)` to `apps/desktop/tests/unit/thread-pause.spec.ts`. Make a disk tree B as in the existing disk tests: critical, B stopped, B not running. Make `FakeHost.resumeAfterPause` for B record the call and return a deferred the test holds. Leave B out of `host.running`. Call `owner.setDiskCritical(false)` without awaiting, and wait until `resumeAfterPause` was called for B. Then `await owner.setDiskCritical(true)`, release the deferred, and `await owner.flush()`. Then add B to `host.running` and call `owner.runStarted(ref("B"))`. Expect `owner.isPaused(ref("B"))` to be true, `owner.viewOf(ref("B"))?.cause` to be `"disk"`, and the saved pause file to still list B's tree with B as cut. Use `expect.poll` until `host.stopped.map((s) => s.id)` contains `"B"`. Before the fix, the tree is deleted and `isPaused` is false.
- [x] R2.3 (rule 2, finding 3: a shell prompt still runs directly under a critical hold). Remove the shell exception, so a start's first message always waits at the critical level, as a shell command typed in an idle thread does.
  - In `app-store-workspace.ts`, widen the `options` of `WorkspaceOwnerHost.submitComposerToSession` to `{ readonly startedBy?: "user"; readonly userSubmit?: true; readonly allowCommands: false }`.
  - In `beginThreadStart`, the condition `store.diskLevel() === "critical" && !parseShellCommand(prompt)` becomes `store.diskLevel() === "critical"`. Its options become `parseShellCommand(prompt) ? { userSubmit: true, allowCommands: false } : { startedBy: "user", allowCommands: false }`. A shell prompt needs `userSubmit: true`, because the composer refuses a shell command that is not the user's own submit (`SHELL_FROM_AGENT_ERROR`). This prompt is the text the user typed in New thread. At the critical level the composer then queues it as a follow-up (Decision 5), and the gate holds it.
  - Test: add `test("a shell prompt whose disk turned critical during setup is queued, not run", ...)` to `thread-start.spec.ts`. In `makeHost`, add a `submitComposerToSession` that records `{ text, options }` in a new `submitted` list and resolves. Use a `diskLevel` that returns `"normal"` until `refreshState` has been called once, and `"critical"` after. Run `beginThreadStart(host, input({ prompt: "!echo hi" }))` and await `done`. Expect `messages` (the `sendMessageToSession` recorder) to be empty, and `submitted` to equal `[{ text: "!echo hi", options: { userSubmit: true, allowCommands: false } }]`. Before the fix, `messages` holds `"!echo hi"`.
- [x] R2.4 Run every `Verified by` command of both spec files, the three new tests, the whole `thread-pause.spec.ts`, `thread-start.spec.ts`, `disk-space.spec.ts` (unit and core) and `new-thread-start.spec.ts` files, and the reviewer's three probes above. Commit and push.

## Review fix round 3

The user authorized this round. They decided to drop the automatic continue after a critical stop. A tree that the disk paused (cause `"disk"`) now stays paused until the user presses Resume. Both new findings were in the automatic-continue race handling: the missed second resume at pause-owner.ts:412, and the double stop by `stopNow` and `holdResumed` at pause-owner.ts:450. So this round removes that machinery and does not patch it. Both findings go away with the code.

Unchanged: starts the gate holds at low or critical, and a new thread waiting for disk space, still go on by themselves when the level falls. Queued messages are kept. Resume and "Resume anyway" work as before, with the disk note.

The contract changed: two requirements and two scenarios of `specs/disk-space-pause/spec.md` are reworded (see the report). `proposal.md` and `design.md` (Decisions 6 and 9, goals, review bar, risks) are updated. Commit these openspec edits with R3.1.

- [x] R3.1 Remove the automatic continue from `apps/desktop/electron/thread-pause/pause-owner.ts`. Use `git show origin/jk:apps/desktop/electron/thread-pause/pause-owner.ts` as the reference for "the base version".
  - Delete `continueDiskTrees()`, and its calls in `runEnded` and `setDiskCritical`.
  - Delete `holdResumed()`. In the keep path (`else` branch) of `resumeNow`, call `await this.requestPause(ref);` for each resumed thread, as the base version does.
  - Make `runStarted` equal to the base version: no disk branch, always `this.requestPause(ref).catch(() => undefined);`.
  - `resume(root: ThreadRef): Promise<void>` loses its `options` parameter, and `resumeNow(root)` loses its parameter too.
  - Make `resumeNow` equal to the base version, except for the note expression `listed.cut ? (tree.cause === "disk" ? DISK_NOTE : CUT_NOTE) : RESUMED_NOTE`. This removes `tree.stopping = false`, `gaveWay`, `interrupted`, the loop guard, the check after the loop, the `!tree.stopping` branch test and the late `tree.stopping` re-save.
  - `setDiskCritical(critical)` becomes:

    ```ts
    /** Only the change into critical stops threads; nothing continues on its own when it ends. */
    async setDiskCritical(critical: boolean): Promise<void> {
      const was = this.diskCritical;
      this.diskCritical = critical;
      if (!critical || was) return;
      // pause() adds its tree before it awaits, so the stop does not wait for the steps to end.
      const pausing = this.pausableRoots().map((root) => this.pause(root, "disk"));
      // A Resume in progress is the user's: the critical change leaves it alone.
      const stopping = [...this.trees.values()]
        .filter((tree) => !tree.resuming && this.isTreeRunning(tree))
        .map((tree) => this.stopNow(tree.root));
      await Promise.all([...pausing, ...stopping]);
    }
    ```

    Delete the line that set `tree.stopping = true` for resuming trees. Skipping a resuming tree replaces all the earlier race handling. A user's Resume that meets a new critical level finishes, and its runs go on as after "Resume anyway". The tree is never stopped while it resumes, so it is never deleted with stopped threads in it.
- [x] R3.2 In `apps/desktop/electron/application/app-store.ts`, delete `settleDiskTrees()` and its call in `initializeInternal()`. After a restart the owner starts with `diskCritical` false. A first reading at the critical level then stops what runs (nothing), and a normal reading continues nothing.
- [x] R3.3 Display of a disk tree after the level falls (Decision 9):
  - `SessionRecord.pause.cause` in `apps/desktop/contracts/desktop-state.ts` becomes `cause?: "disk" | "disk-cleared"`.
  - In `withThreadPause` (`app-store.ts`), project a view with `cause === "disk"` as `"disk"` while `this.diskMonitor.level() === "critical"`, else as `"disk-cleared"`. Compare that projected value in `sameView`. Level changes already emit (R1.5), so the record changes when the level falls.
  - `threadIndicator` (`apps/desktop/contracts/thread-groups.ts`): `"disk"` keeps giving `"pausing"` or `"paused"`. `"disk-cleared"` falls through to the user-pause rule (`"pausing"` or `"user-paused"`).
  - `thread-pause-chip.tsx`: `"disk"` stays as it is ("Paused - disk almost full" and "Resume anyway"). For `"disk-cleared"`, show `t("threadPause.pausedDiskWasFull")` and the usual "Resume" button, with `data-cause="disk-cleared"`.
  - `sidebar.tsx`: the title helper at line 224 maps only `"disk"` to `"disk-critical"`. The `user-paused` mark's title becomes `thread.session.pause?.cause === "disk-cleared" ? t("threadPause.pausedDiskWasFull") : t("threadPause.paused")`.
  - `apps/desktop/src/i18n/messages/en.ts`: add `"threadPause.pausedDiskWasFull": "Paused - disk was almost full"`. Change `settings.turns.diskPause.description` to "While free space is low, scheduled runs, reviewers and babysitters wait. When the disk is almost full, running threads stop and nothing new starts. Held work goes on once space is free; stopped threads wait for you to resume them."
- [x] R3.4 Tests in `apps/desktop/tests/unit/thread-pause.spec.ts`:
  - Rename and rewrite the test "a critical disk level stops every running tree and later continues only the trees it paused" to "a critical disk level stops every running tree and keeps the trees it paused until Resume", following the reworded scenario.
    - After the runs end, call `setDiskCritical(false)` (low), then `setDiskCritical(false)` again (normal), and `await owner.flush()`. Expect `host.resumed` to be empty, and A, B, U and Q still paused.
    - Then `await owner.resume(ref("A"))`. Expect `host.resumed` to equal A and A1 with `DISK_NOTE.text`, `isPaused(ref("A"))` to be false, and `isPaused(ref("B"))` to be true.
    - A new owner loaded from the file saved while critical has A and B with the cause `"disk"`. After `setDiskCritical(false)` and `flush()`, its host's `resumed` is empty.
  - Delete the tests "an automatic continue that meets a new critical level leaves the tree paused" and "a critical level that arrives while a continue is dispatched keeps the tree paused and stops the run". They test code that no longer exists.
  - Keep "a second critical reading does not stop a thread the user resumed anyway".
  - Add `test("a critical level during the user's Resume leaves the resume alone", ...)`. Make disk tree A (critical, A stopped, A not running), then call `setDiskCritical(false)`. Make `resumeAfterPause` for A add A to `host.running` and call `void owner.setDiskCritical(true)` before it resolves. `await owner.resume(ref("A"))` and `await owner.flush()`. Expect `host.resumed` to equal `[{ id: "A", text: DISK_NOTE.text }]`, `host.stopped.map((s) => s.id)` to equal `["A"]` (the first stop only), and `isPaused(ref("A"))` to be false. Before R3.1, the critical change stops A a second time.
- [x] R3.5 Tests in `apps/desktop/tests/core/disk-space.spec.ts`:
  - Rename the test "a full disk stops a running turn, holds new messages, and both go on when space returns" to "a full disk stops a running turn and holds new messages; the messages go on when space returns, the stopped thread on Resume". Rewrite its end after the 13 GB reading as the reworded scenario says. B gets "hello B 2" once. A's row has `data-sidebar-indicator="user-paused"` with a mark titled "Paused - disk was almost full". A's header shows that text and "Resume". There is no request for A within 3 seconds. Then the user clicks "Resume", A's next request holds the disk note once, then "queued A 1" once, and A's row is neither `paused` nor `user-paused`.
  - Rename "a disk-paused thread continues after a restart when the disk is fine" to "a disk-paused thread stays paused after a restart and continues on Resume". After `rig.relaunch()`, with no reading fed, A's header shows "Paused - disk was almost full" and "Resume", and the model gets no request for A within 3 seconds. After the user clicks "Resume", A's next request holds the disk note exactly once, and A gets its reply.
- [x] R3.6 Run every `Verified by` command of both spec files, the whole `thread-pause.spec.ts`, `turn-gate.spec.ts`, `thread-start.spec.ts`, `disk-space.spec.ts` (unit and core), `thread-pause.spec.ts` (core) and `new-thread-start.spec.ts` files, and `pnpm --dir apps/desktop run typecheck`. Confirm with `grep -n "continueDiskTrees\|holdResumed\|automatic\|settleDiskTrees" apps/desktop/electron` that nothing is left. Commit and push.
