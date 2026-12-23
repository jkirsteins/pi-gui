# Tasks

Groups 1 to 3 are built (f971e52e). For groups 4 to 7, the spike diff against f971e52e is `/tmp/fscrt-spike-round2.diff`, for reference; it also holds the round-1 test edits the spike made on top. The driver test file is `/tmp/fscrt-stop-test.mts`. Group 8 was spiked in `/tmp/fscrt-base`. Run `pnpm --dir apps/desktop build` once after task 1.1. The test edits need no rebuild. Run the core tests with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background` and with `PI_GUI_PROCESS_ROLE`, `PI_GUI_RUNTIME_CONFIG`, `PI_SESSION_FILE`, `PI_SESSION_ID` and `PI_GUI_LAG_PROBE` unset.

Rule for every test edit: keep every `expect` and its expected value. Change only where the value is read from.

## 1. Test hooks and helpers

- [x] 1.1 In `apps/desktop/electron/main.ts`, in the `__PI_APP_TEST_HOOKS` object of the `if (appTestMode)` block, add these two entries right after `runtimeProcesses: () => store.runtimeProcesses(),`:
  `orchestrationChildren: () => store.snapshot().orchestrationChildren,` and
  `queuedMessages: (sessionRef: SessionRef) => store.getQueuedComposerMessages(sessionRef),`.
  Verify: `pnpm --filter @pi-gui/desktop run typecheck` passes.
- [x] 1.2 At the end of `apps/desktop/tests/helpers/electron-app.ts`, add two exported helpers in the style of `runOrchestrationRuntimeTool`:
  - `getMainChildRecords(harness: DesktopHarness): Promise<DesktopAppState["orchestrationChildren"]>`. It awaits `harness.firstWindow()`, then `harness.electronApp.evaluate(...)` calls `__PI_APP_TEST_HOOKS.orchestrationChildren()`. It throws `"Child-record hook is unavailable"` when the hook is missing. Doc comment: `/** Test mode: main's full child records, which the window no longer receives. */`
  - `getMainQueuedMessages(harness: DesktopHarness, sessionRef: SessionRef): Promise<DesktopAppState["queuedComposerMessages"]>`. It calls `__PI_APP_TEST_HOOKS.queuedMessages(ref)` with `sessionRef` as the evaluate argument. It throws `"Queue hook is unavailable"` when the hook is missing. Doc comment: `/** Test mode: main's whole queue of a thread, thread messages included. */`
  Verify: typecheck passes and `pnpm exec prettier --check apps/desktop/tests/helpers/electron-app.ts` passes.
- [x] 1.3 In `apps/desktop/tests/helpers/stop-work-rig.ts`, make `childOf` read `state.childThreadLinks.find(...)` instead of `state.orchestrationChildren.find(...)`. Its return type and the type of `found` become `ChildThreadLink`. `childRef` takes a `ChildThreadLink`. The import of `OrchestrationChildThread` from `../../contracts/desktop-state` becomes an import of `ChildThreadLink`. Verify: typecheck passes, and `stop-child-thread.spec.ts` "stopping a thread that is not a direct child is refused" passes (it fails today at `childOf`).

## 2. Tests from the brief

- [x] 2.1 `apps/desktop/tests/core/ui-state-persistence.spec.ts`: import `getMainChildRecords`.
  - In "drafts, settings and child changes survive a quit right after the change", replace `expect(state.orchestrationChildren.map((entry) => entry.title)).toEqual(["Renamed child"]);` with the same `expect` on `(await getMainChildRecords(secondRun)).map((entry) => entry.title)`.
  - In "children in an older ui-state file move into the child store", build `goals` from `(await getMainChildRecords(secondRun)).map((c) => [c.id, c.goal])`, and remove the now unused `const state = await getDesktopState(window);` line in that block.
  Verify: the migration scenario's check (`pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "children in an older ui-state file move into the child store"`) and `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "drafts, settings and child changes survive a quit right after the change"` pass.
- [x] 2.2 `apps/desktop/tests/core/same-project-thread-messages.spec.ts`, "a parent and its child message each other with the origin header": replace the two lines `const before = await getDesktopState(s.window);` and `const record = before.orchestrationChildren[0]!;` with `const record = (await getDesktopState(s.window)).childThreadLinks[0]!;`. Verify: `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a parent and its child message each other with the origin header"` passes.
- [x] 2.3 `apps/desktop/tests/core/turn-gate.spec.ts`: import `getMainChildRecords` and `getMainQueuedMessages`.
  - "a child started over the limit waits visibly and starts when a slot frees": inside the final poll, replace the `getDesktopState` and `state.orchestrationChildren.find(...)` lines with `const record = (await getMainChildRecords(rig.harness)).find((entry) => entry.id === child.id);`.
  - "a busy machine pauses a scheduled run and a reviewer, then resumes them": `const children = await getMainChildRecords(rig.harness);`.
  - "follow-ups held at the gate all arrive in order": in the poll for the last follow-up, read `(await getMainQueuedMessages(rig.harness, ref)).at(-1)?.text` instead of the window's `queuedComposerMessages`. Give the poll after `releaseChild.resolve()` a timeout: `await expect.poll(() => statusOf(rig, ref), { timeout: 30_000 }).toBe("idle");`.
  Verify: the turn-slots scenario checks "a child started over the limit waits visibly and starts when a slot frees" and "follow-ups held at the gate all arrive in order", and the load-pause check "a busy machine pauses a scheduled run and a reviewer, then resumes them", pass. Also run `-g "follow-ups held at the gate all arrive in order" --repeat-each=10 --workers=3` and report 10 passes.
- [x] 2.4 Commit the change folder with these edits, push, and open the draft pull request against `jk`.

## 3. Other tests that read child records from the window

- [x] 3.1 Link fields only. Read `childThreadLinks` from the window state:
  - `child-parent-flag.spec.ts` "a child thread reads its parent session id, also after a restart": `(await getDesktopState(window)).childThreadLinks[0]!`.
  - `runtime-process.spec.ts`: in "a lead and its child thread share one runtime process ...", `state.childThreadLinks[0]!`. In `sessionChildren`, `state.childThreadLinks.map(...)`. In "a thread starts a child thread and a scheduled task from its runtime process", the poll on line 948 reads `childThreadLinks.length`, and `const child = state.childThreadLinks[0]!`.
  - `thread-hierarchy-archive.spec.ts`: both `toHaveLength(4)` checks read `childThreadLinks`.
  - `parallel-streaming.spec.ts`: the poll for 24 children reads `childThreadLinks.length`, and the poll for `["complete", "failed"]` reads `childThreadLinks.slice(0, 2)`.
  Verify: child-parent-flag "a child thread reads its parent session id, also after a restart", runtime-process "a lead and its child thread share one runtime process and another thread has its own", "an extension's environment change stays inside its family", "archiving a task ends its family's process and the processes its commands started" and "a thread starts a child thread and a scheduled task from its runtime process" pass.
- [x] 3.2 Fields only main holds. Import `getMainChildRecords` and read `getMainChildRecords(harness)`:
  - `parallel-streaming.spec.ts`: the two polls that check `child.transcript` ("Initial worker output" and "片段39").
  - `orchestration-runtime-tools.spec.ts`: the `find` by `sourceToolCallId === "create-child-start-ack"`, and both `filter`s by `sourceToolCallId === "create-child-delivery-failure"` (drop the now unused `const state = await getDesktopState(window);`). Leave the push recorder that sums `orchestrationChildren` transcript rows as it is: it proves pushes carry none.
  - `turn-changes-main-block.spec.ts`: `const loaded = await getMainChildRecords(harness);`.
  Verify: turn-changes-main-block "a 50-file turn blocks main for less than 20 ms" passes, and `pnpm --filter @pi-gui/desktop run typecheck` passes.
- [x] 3.3 Run the window-state-payload scenario check, "Core tests that read child records pass and compare the same fields", and confirm its 5 tests pass. Also run the `childOf` users once: archive-finished-task, archived-schedules-removed, stop-child-thread, task-done-stand-down, task-pull-requests and thread-archive-stops-work. Each must get past its `childOf` call. Report any later failure with its step, but do not fix it: design.md Non-Goals lists the known ones.
- [x] 3.4 Confirm that no test reads child records from the window anymore: `rg -n "orchestrationChildren" apps/desktop/tests/core apps/desktop/tests/helpers` shows only seeds of saved state, `ui-state.json` field checks, the push recorder in orchestration-runtime-tools, `helpers/state-push-log.ts`, a comment in sidebar-hierarchy and the new helper. Do not edit `apps/desktop/tests/perf` (out of scope, see design.md Non-Goals). Run `pnpm exec prettier --check` and `pnpm exec eslint` on the files you changed; the repo-wide `pnpm format:check` and `pnpm lint` fail on `jk` until groups 8 and 9. Then commit and push.

## 4. State-owner guard and the worktree tracker

- [x] 4.1 `apps/desktop/electron/platform/worktrees/worktree-tracking.ts`: add `import { join } from "node:path";`. In `WorktreeTracker`, replace the constructor parameter `private readonly filePath: string` with `userDataDir: string`, add the field `private readonly filePath: string;` above the constructor, and set `this.filePath = join(userDataDir, "tracked-worktrees.json");` in the constructor body. The other two parameters stay `private readonly`.
- [x] 4.2 `apps/desktop/electron/application/app-store.ts`: pass `options.userDataDir` as the first argument of `new WorktreeTracker(...)` instead of `join(options.userDataDir, "tracked-worktrees.json")`. Change the log after `this.worktreeTracker.load()` to `"[app-store] the tracked worktrees file is invalid; worktree tracking off"`. After this, `rg -n "tracked-worktrees" apps/desktop/electron apps/desktop/src apps/desktop/contracts packages/*/src` lists only `worktree-tracking.ts`.
- [x] 4.3 `scripts/state-owner-boundary.test.mjs`:
  - Add `const worktreeTracker = "apps/desktop/electron/platform/worktrees/worktree-tracking.ts";` after `threadPauseStore`.
  - Add the rule `{ token: /tracked-worktrees\.json/, name: "tracked-worktrees.json", owners: [worktreeTracker] }` to `durableStateOwners`, before the `writeFileAtomicQueued` rule.
  - Add `worktreeTracker` as the last owner of the `writeFileAtomicQueued` rule.
  - In the test "the state-owner guard rejects durable review and checkpoint state outside its owners", after the checkpoint assert, add two asserts:
    - `durableStateViolations("apps/desktop/electron/application/app-store.ts", 'new WorktreeTracker(join(userDataDir, "tracked-worktrees.json"))')` deep-equals `["apps/desktop/electron/application/app-store.ts: uses tracked-worktrees.json outside its owner module"]`;
    - `durableStateViolations(worktreeTracker, 'join(userDataDir, "tracked-worktrees.json")')` deep-equals `[]`.
- [x] 4.4 `apps/desktop/tests/unit/worktree-tracking.spec.ts`: pass `join(dir, "blocker")` as the tracker's first argument. Verify: the worktree-cleanup scenario check passes. The ui-state-persistence check "Only the UI state owner can write UI state" passes (it failed before 4.1 to 4.3). Commit and push.
- [x] 4.5 Run every scenario check of the ui-state-persistence requirement "Saves are coalesced and survive a restart" in the delta: 5 checks, including the reworded quit scenario, whose test already reads `getMainChildRecords(secondRun)`. No code change. Report each result.

## 5. Question-card tests

- [x] 5.1 `apps/desktop/tests/core/runtime-process.spec.ts`:
  - In "pi-gui's built-in tools are offered and answered in a thread's runtime process", replace the click on `getByRole("button", { name: "first option" })` with `await answerCard(rig.window, "first option");`.
  - In "an extension's question in the runtime process is answered in the window" and "the first message after a crash shows the tool's question", replace the click on the "blue" button with `await answerCard(rig.window, "blue");`.
  - In "an agent's forced git command asks the user and runs only after Allow once":
    - add `const body = rig.window.getByTestId("question-record-body").last();` after `const card = ...`;
    - keep `await expect(card).toContainText("Allow a forced git command?");`;
    - assert `"git add -f a.md && echo staged-a"` and `rig.workspacePath` on `body` instead of `card`;
    - for the second command, assert `await expect(card).toContainText("Allow a forced git command?");` and then `"git add --force b.md"` on `body`.

  Verify: run those 4 tests plus "a refused forced git command does not run" (5 pass). Run the git-force-guard delta checks (the 3 unit checks and the 2 runtime-process checks). Commit and push.

## 6. Stop leaves no older "running" update after idle

- [x] 6.1 Copy `/tmp/fscrt-stop-test.mts` to `packages/pi-sdk-driver/test/stop-after-lagging-events.test.mts` unchanged. It is `queue-after-settle.test.mts`'s setup with three changes:
  - the fake model ends its stream with an `"aborted"` error when the abort signal fires;
  - it sets `modelStarted` when a model call begins;
  - its listener holds the first "running" `sessionUpdated` after `modelStarted`.

  Its one test is "a stopped run's earlier updates never reach the app after its idle update". Before 6.2, run the child-thread-control driver scenario check and confirm that it fails with "running" updates after "idle".
- [x] 6.2 `packages/pi-sdk-driver/src/session-supervisor.ts`, `cancelCurrentRun`, at its end: replace `await this.persistSnapshot(record);` and `await this.emit(record, sessionUpdatedEvent(record));` with:

  ```ts
  // Updates the stopped run queued before this point still say "running". The idle update
  // goes after them, and Stop returns only once it is sent, so main never sees the stopped
  // thread running again.
  this.queueDriverEvents(record, [sessionUpdatedEvent(record)]);
  await record.eventQueue;
  ```

  Keep `this.whenIdle(record);` after it. Verify:
  - the driver scenario check passes;
  - the whole driver suite passes (`env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm --filter @pi-gui/pi-sdk-driver test`);
  - the check of "Stop mid-tool-call, then archive" passes, which runs it 5 times at 3 workers;
  - `stop-running-prompt`, `thread-pause`, `child-completion-notice`, `stop-child-thread`, `thread-archive-stops-work` and `queued-messages` pass in one run.

  Commit and push.

## 7. Stand-down test races

- [x] 7.1 `apps/desktop/tests/core/task-done-stand-down.spec.ts`, `moveToDone`: before filling the composer, add a two-line comment and the wait:

  ```ts
  // The composer belongs to the thread the window shows, which can lag the selection. Both task
  // threads are titled "Ship it", so wait for the lead's own first message.
  await expect(rig.window.getByTestId("transcript")).toContainText("Lead this task.");
  ```

- [x] 7.2 `apps/desktop/tests/helpers/electron-app.ts`, `startThreadFromSurface`: between `await expect(startButton).toBeEnabled({ timeout: 15_000 });` and `await startButton.click();`, insert:

  ```ts
  // Right after launch the composer drops its "Starting pi..." line and can flash a model notice,
  // which moves the button by up to 27 px. A press that lands before the move releases outside
  // the button, so no click fires. Click only once the button has stopped moving.
  await expect
    .poll(
      async () => {
        const boxes: string[] = [];
        for (let read = 0; read < 3; read += 1) {
          if (read > 0) await window.waitForTimeout(100);
          boxes.push(JSON.stringify(await startButton.boundingBox()));
        }
        return new Set(boxes).size === 1;
      },
      { message: "The Start thread button kept moving", timeout: 10_000 },
    )
    .toBe(true);
  ```

- [x] 7.3 Verify:
  - both task-stages delta checks pass (each runs 5 times at 3 workers);
  - `task-done-stand-down.spec.ts` with `--repeat-each=25 --workers=5` passes 50 of 50;
  - every core file that calls `startThreadFromSurface` passes in one run at 4 workers. List them with `rg -l startThreadFromSurface apps/desktop/tests/core`. Report any failure with its step and say whether it also fails without 7.2.

  Run `pnpm exec prettier --check` and `pnpm exec eslint` on the files changed in groups 4 to 7, and `pnpm --filter @pi-gui/desktop run typecheck`. The repo-wide `pnpm format:check` and `pnpm lint` pass only after groups 8 and 9. Commit and push.

## 8. Lint runs to completion and passes

- [x] 8.1 Root `package.json`: change the `lint` script to `"pnpm build:shared && node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js . --max-warnings 0"`. In `docs/ci-baseline.md`, item 2 (`pnpm lint`), add one sentence: "ESLint runs with an 8 GB heap: the typed-lint programs need about 5 GB, more than Node's default limit."
- [x] 8.2 Fix every error `pnpm lint` then reports, without disabling a rule or loosening the config. On b78a056b these are the 10 errors below. If the branch has merged a newer `jk`, fix the new ones in the same way: type the value, or handle the promise.
  - `apps/desktop/tests/core/epic-workflow.spec.ts`, "the add card is shown and approved in the app": `const list = JSON.parse(await readFile(listPath, "utf8")) as { tasks: unknown[] };`.
  - `apps/desktop/tests/unit/lag-workload.spec.ts`: both `const workload = JSON.parse(...)` lines get `as { extensions: unknown }`.
  - `apps/desktop/tests/unit/workflow-plan.spec.ts`, "adds that are refused, declined or out of date change nothing": replace `const expected = structuredClone(before);` and the `expected[0]!.nodes.push({...})` call with `const expected = before.map((workflow, index) => index === 0 ? { ...workflow, nodes: [...workflow.nodes, { taskId: "TASK-1.8", title: "Title TASK-1.8", ordinal: 8000, waitsOn: [], status: "waiting" as const }] } : workflow);`.
  - `packages/pi-sdk-driver/test/sent-from-phone.test.mts`, inside the `calls === 3` branch: replace `void held.then(() => { const next = reply(model, text); void (async () => { for await (const event of next) out.push(event); })(); });` with `held.then(async () => { for await (const event of reply(model, text)) out.push(event); }).catch(() => undefined);`.

  Run `pnpm exec prettier --write` on the files this task touched. Verify:
  - the repo-checks scenario check `pnpm lint` exits 0;
  - `workflow-plan.spec.ts` and `lag-workload.spec.ts` pass (`pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts apps/desktop/tests/unit/lag-workload.spec.ts`);
  - `sent-from-phone.test.mts` passes in the driver suite;
  - the epic-workflow test "the add card is shown and approved in the app" passes.

  Commit and push.

## 9. Formatting (its own commit, made last)

- [x] 9.1 Do this after every other task, so no later edit needs a reformat. Append to `.prettierignore`:

  ```
  # OpenSpec documents: Prettier strips spaces inside code spans (`` `, ` `` becomes `,`) and
  # breaks text around escaped backticks, which changes what specs and plans say.
  /openspec/**/*.md
  ```

  In `docs/ci-baseline.md`, item 1, change "configuration, and Markdown" to "configuration, and Markdown outside `openspec/` (Prettier would change what OpenSpec documents say)".
- [x] 9.2 Run `pnpm format`. Check with `git diff --stat` that it changed no Markdown file and only reformatted code (on b78a056b: 12 files). Verify:
  - the repo-checks scenario check `pnpm format:check` exits 0;
  - `node --test scripts/format-guard.test.mjs` passes;
  - `pnpm lint` still exits 0.

  Commit 9.1 and 9.2 alone, with the message "Format: leave OpenSpec Markdown out of Prettier, reformat code", and push.

## Review fix round 1

- [x] R1.1 (finding 1, accepted under rule 1: a demonstrated regression). In `packages/pi-sdk-driver/src/session-supervisor.ts`, `cancelCurrentRun`, the idle update now goes through `queueDriverEvents` with the default `persistSnapshot: true`. The queue step saves first. `chainRecoveringEventQueue` logs and swallows a save error, so the idle update is never sent, yet Stop resolves. Before this PR, `await this.persistSnapshot(record)` threw out of `cancelCurrentRun`, and the composer showed the error.
  - Fix: save before queueing, outside the queue, and queue only the emit. Replace
    ```ts
    this.queueDriverEvents(record, [sessionUpdatedEvent(record)]);
    await record.eventQueue;
    ```
    with
    ```ts
    await this.persistSnapshot(record);
    this.queueDriverEvents(record, [sessionUpdatedEvent(record)], { persistSnapshot: false });
    await record.eventQueue;
    ```
    Keep the comment above it and add one line to it: `// A failed save rejects Stop, as before, instead of being swallowed by the queue.`
  - Ordering is unchanged: the idle update is still sent after every update queued before it. A save error now rejects Stop before anything is queued, as it did before this PR.
  - Test: replace `packages/pi-sdk-driver/test/stop-after-lagging-events.test.mts` with `/tmp/fscrt-stop-test-r1.mts`. The file adds `readFile` to the `node:fs/promises` import and a `corruptCatalog()` helper to `setUp`, which writes "not valid JSON" over `catalogs.json` and returns an undo. It also adds a second test, "a stop whose idle state cannot be saved fails instead of reporting success". That test holds a "running" update, corrupts the catalog, stops the run, releases the hold after 50 ms, and expects Stop to reject with `SyntaxError`. Then it restores the catalog, because the session's cleanup reads it.
  - Designer's spike: on the PR build (ea9ab1a8) the new test fails with "Missing expected rejection (SyntaxError)". With the fix, both tests in the file pass 4 of 4. The whole driver suite passes except two tests: the reviewer's own mutant, which now gets the rejection, and the compatibility-boundary test, which needs `src/` and fails only in a copy.
  - Verify: the child-thread-control driver scenario check (it runs this file); the whole driver suite; the "Stop mid-tool-call, then archive" check (5 runs).
- [x] R1.2 (finding 2, accepted under rule 3: the check misses a failure inside the review bar). In `apps/desktop/tests/core/parallel-streaming.spec.ts`, the 24 comes from the window's links, but the two `.every()` polls run on main's records. A hook that returns only one record makes both pass. The window-state-payload scenario requires the initial and the streamed text in all 24 records.
  - Fix: in both polls, read `const records = await getMainChildRecords(harness);` and return `records.length === children.length && records.every(...)`, with the same `every` callback as now. `children` is the seeded array of 24; the test already uses `children.length`.
  - Verify: the window-state-payload scenario check passes. Then prove the check: temporarily change the `orchestrationChildren` hook in `apps/desktop/electron/main.ts` to `store.snapshot().orchestrationChildren.slice(10, 11)`, run `pnpm --dir apps/desktop build`, and run "24 parallel children keep drafts and final states without per-token full-state clones". It must fail at the first `.every()` poll. Revert the hook, rebuild, and run it again: it must pass. Do not commit the mutation.
- [x] R1.3 Commit R1.1 and R1.2 together and push. The contract does not change: no scenario text and no `Verified by` command changes. The new driver test lives in the file the existing driver scenario already runs.
