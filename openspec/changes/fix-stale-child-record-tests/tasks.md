# Tasks

The spike in `/tmp/fscrt-spike` made exactly these edits. Its full diff is `/tmp/fscrt-spike.diff`, for reference. Run `pnpm --dir apps/desktop build` once after task 1.1. The test edits need no rebuild. Run the core tests with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background` and with `PI_GUI_PROCESS_ROLE`, `PI_GUI_RUNTIME_CONFIG`, `PI_SESSION_FILE`, `PI_SESSION_ID` and `PI_GUI_LAG_PROBE` unset.

Rule for every test edit: keep every `expect` and its expected value. Change only where the value is read from.

## 1. Test hooks and helpers

- [ ] 1.1 In `apps/desktop/electron/main.ts`, in the `__PI_APP_TEST_HOOKS` object of the `if (appTestMode)` block, add these two entries right after `runtimeProcesses: () => store.runtimeProcesses(),`:
  `orchestrationChildren: () => store.snapshot().orchestrationChildren,` and
  `queuedMessages: (sessionRef: SessionRef) => store.getQueuedComposerMessages(sessionRef),`.
  Verify: `pnpm --filter @pi-gui/desktop run typecheck` passes.
- [ ] 1.2 At the end of `apps/desktop/tests/helpers/electron-app.ts`, add two exported helpers in the style of `runOrchestrationRuntimeTool`:
  - `getMainChildRecords(harness: DesktopHarness): Promise<DesktopAppState["orchestrationChildren"]>`. It awaits `harness.firstWindow()`, then `harness.electronApp.evaluate(...)` calls `__PI_APP_TEST_HOOKS.orchestrationChildren()`. It throws `"Child-record hook is unavailable"` when the hook is missing. Doc comment: `/** Test mode: main's full child records, which the window no longer receives. */`
  - `getMainQueuedMessages(harness: DesktopHarness, sessionRef: SessionRef): Promise<DesktopAppState["queuedComposerMessages"]>`. It calls `__PI_APP_TEST_HOOKS.queuedMessages(ref)` with `sessionRef` as the evaluate argument. It throws `"Queue hook is unavailable"` when the hook is missing. Doc comment: `/** Test mode: main's whole queue of a thread, thread messages included. */`
  Verify: typecheck passes and `pnpm exec prettier --check apps/desktop/tests/helpers/electron-app.ts` passes.
- [ ] 1.3 In `apps/desktop/tests/helpers/stop-work-rig.ts`, make `childOf` read `state.childThreadLinks.find(...)` instead of `state.orchestrationChildren.find(...)`. Its return type and the type of `found` become `ChildThreadLink`. `childRef` takes a `ChildThreadLink`. The import of `OrchestrationChildThread` from `../../contracts/desktop-state` becomes an import of `ChildThreadLink`. Verify: typecheck passes, and `stop-child-thread.spec.ts` "stopping a thread that is not a direct child is refused" passes (it fails today at `childOf`).

## 2. Tests from the brief

- [ ] 2.1 `apps/desktop/tests/core/ui-state-persistence.spec.ts`: import `getMainChildRecords`.
  - In "drafts, settings and child changes survive a quit right after the change", replace `expect(state.orchestrationChildren.map((entry) => entry.title)).toEqual(["Renamed child"]);` with the same `expect` on `(await getMainChildRecords(secondRun)).map((entry) => entry.title)`.
  - In "children in an older ui-state file move into the child store", build `goals` from `(await getMainChildRecords(secondRun)).map((c) => [c.id, c.goal])`, and remove the now unused `const state = await getDesktopState(window);` line in that block.
  Verify: the migration scenario's check (`pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "children in an older ui-state file move into the child store"`) and `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "drafts, settings and child changes survive a quit right after the change"` pass.
- [ ] 2.2 `apps/desktop/tests/core/same-project-thread-messages.spec.ts`, "a parent and its child message each other with the origin header": replace the two lines `const before = await getDesktopState(s.window);` and `const record = before.orchestrationChildren[0]!;` with `const record = (await getDesktopState(s.window)).childThreadLinks[0]!;`. Verify: `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a parent and its child message each other with the origin header"` passes.
- [ ] 2.3 `apps/desktop/tests/core/turn-gate.spec.ts`: import `getMainChildRecords` and `getMainQueuedMessages`.
  - "a child started over the limit waits visibly and starts when a slot frees": inside the final poll, replace the `getDesktopState` and `state.orchestrationChildren.find(...)` lines with `const record = (await getMainChildRecords(rig.harness)).find((entry) => entry.id === child.id);`.
  - "a busy machine pauses a scheduled run and a reviewer, then resumes them": `const children = await getMainChildRecords(rig.harness);`.
  - "follow-ups held at the gate all arrive in order": in the poll for the last follow-up, read `(await getMainQueuedMessages(rig.harness, ref)).at(-1)?.text` instead of the window's `queuedComposerMessages`. Give the poll after `releaseChild.resolve()` a timeout: `await expect.poll(() => statusOf(rig, ref), { timeout: 30_000 }).toBe("idle");`.
  Verify: the turn-slots scenario checks "a child started over the limit waits visibly and starts when a slot frees" and "follow-ups held at the gate all arrive in order", and the load-pause check "a busy machine pauses a scheduled run and a reviewer, then resumes them", pass. Also run `-g "follow-ups held at the gate all arrive in order" --repeat-each=10 --workers=3` and report 10 passes.
- [ ] 2.4 Commit the change folder with these edits, push, and open the draft pull request against `jk`.

## 3. Other tests that read child records from the window

- [ ] 3.1 Link fields only. Read `childThreadLinks` from the window state:
  - `child-parent-flag.spec.ts` "a child thread reads its parent session id, also after a restart": `(await getDesktopState(window)).childThreadLinks[0]!`.
  - `runtime-process.spec.ts`: in "a lead and its child thread share one runtime process ...", `state.childThreadLinks[0]!`. In `sessionChildren`, `state.childThreadLinks.map(...)`. In "a thread starts a child thread and a scheduled task from its runtime process", the poll on line 948 reads `childThreadLinks.length`, and `const child = state.childThreadLinks[0]!`.
  - `thread-hierarchy-archive.spec.ts`: both `toHaveLength(4)` checks read `childThreadLinks`.
  - `parallel-streaming.spec.ts`: the poll for 24 children reads `childThreadLinks.length`, and the poll for `["complete", "failed"]` reads `childThreadLinks.slice(0, 2)`.
  Verify: child-parent-flag "a child thread reads its parent session id, also after a restart", runtime-process "a lead and its child thread share one runtime process and another thread has its own", "an extension's environment change stays inside its family", "archiving a task ends its family's process and the processes its commands started" and "a thread starts a child thread and a scheduled task from its runtime process" pass.
- [ ] 3.2 Fields only main holds. Import `getMainChildRecords` and read `getMainChildRecords(harness)`:
  - `parallel-streaming.spec.ts`: the two polls that check `child.transcript` ("Initial worker output" and "片段39").
  - `orchestration-runtime-tools.spec.ts`: the `find` by `sourceToolCallId === "create-child-start-ack"`, and both `filter`s by `sourceToolCallId === "create-child-delivery-failure"` (drop the now unused `const state = await getDesktopState(window);`). Leave the push recorder that sums `orchestrationChildren` transcript rows as it is: it proves pushes carry none.
  - `turn-changes-main-block.spec.ts`: `const loaded = await getMainChildRecords(harness);`.
  Verify: turn-changes-main-block "a 50-file turn blocks main for less than 20 ms" passes, and `pnpm --filter @pi-gui/desktop run typecheck` passes.
- [ ] 3.3 Run the window-state-payload scenario check, "Core tests that read child records pass and compare the same fields", and confirm its 5 tests pass. Also run the `childOf` users once: archive-finished-task, archived-schedules-removed, stop-child-thread, task-done-stand-down, task-pull-requests and thread-archive-stops-work. Each must get past its `childOf` call. Report any later failure with its step, but do not fix it: design.md Non-Goals lists the known ones.
- [ ] 3.4 Confirm that no test reads child records from the window anymore: `rg -n "orchestrationChildren" apps/desktop/tests/core apps/desktop/tests/helpers` shows only seeds of saved state, `ui-state.json` field checks, the push recorder in orchestration-runtime-tools, `helpers/state-push-log.ts`, a comment in sidebar-hierarchy and the new helper. Do not edit `apps/desktop/tests/perf` (out of scope, see design.md Non-Goals). Run `pnpm format:check` and `pnpm lint`, then commit and push.
