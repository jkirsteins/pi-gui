## 1. Tests first

- [x] 1.1 In `apps/desktop/tests/core/project-runs.spec.ts`, add the test "the run button is visible without hover". Use a project with scripts. Move the mouse to the transcript area and blur the active element. Assert the Run button's computed `opacity` is `"1"` and equals that of the `New thread in <project>` button, and that the Run button is enabled. Do not use `toBeVisible` for this: Playwright counts `opacity: 0` as visible. Confirm it fails on the current code.
- [x] 1.2 Add the test "a project without scripts has a disabled run button until a script appears". Use a project folder with no `package.json` and no `Makefile`. With the mouse away and no focus, assert computed `opacity` `"0.45"`, `toBeDisabled()`, and `title` `No scripts found in package.json or Makefile`. Write `package.json` with `{"scripts":{"hello":"echo hello"}}`. Trigger focus with `harness.electronApp.evaluate(({ BrowserWindow }) => { for (const win of BrowserWindow.getAllWindows()) win.emit("focus"); })`. Assert `toBeEnabled()` and computed `opacity` `"1"`. Confirm it fails on the current code.
- [x] 1.3 In "the menu lists, searches and pins the scripts", replace the last step (open the second project's menu and expect the empty text) with: the second project's Run button is disabled and its `title` is `No scripts found in package.json or Makefile`.
- [x] 1.4 In "a reopened run menu lists its scripts after a dismissed load", read the `listProjectScripts` call count before the first open. Wait for that count plus 1, then plus 2, instead of 1 and 2.

## 2. Implementation

- [x] 2.1 In `RunMenuButton` (`apps/desktop/src/features/project-runs/run-menu.tsx`), add state `hasScripts: boolean | undefined`, starting `undefined`. In a `useEffect` keyed on `api` and `workspace.id`, call `api.listProjectScripts(workspace.id)` once and on each `api.onWindowFocused` event. Set `hasScripts` to `catalog.groups.some((group) => group.scripts.length > 0)`. Ignore errors (leave the state as it is). Ignore answers after unmount. Return the `onWindowFocused` unsubscribe from the effect.
- [x] 2.2 When `hasScripts === false`, render the button with `disabled` and `title="No scripts found in package.json or Makefile"`, and close the menu if it is open. Otherwise keep `title="Run a script"` and the current behaviour.
- [x] 2.3 Delete the `.workspace-row__run-button` opacity rules (lines 1-9) from `apps/desktop/src/styles/project-runs.css`. The shared rule `.icon-button:disabled` in `sidebar.css` (opacity 0.45, cursor default) styles the disabled state; add no new rule.

## 3. Check

- [x] 3.1 Run all tests in `apps/desktop/tests/core/project-runs.spec.ts`; all pass.

## Review fix round 1

All fixes are in `RunMenuButton` in `apps/desktop/src/features/project-runs/run-menu.tsx`, plus one test. No scenario text changes. Task 2.1 said "Ignore errors (leave the state as it is)". That wording was wrong, and the tasks below replace it. `design.md` (enabled when the call fails) is the rule.

- [x] R1.1 Only the latest check may update the button (finding: an older empty reply undoes a newer one). Inside the existing `useEffect`, replace `let cancelled = false` with `let latest = 0` and `let disposed = false`. In `check`, set `const id = ++latest`. In both `.then` and `.catch`, return early unless `!disposed && id === latest`. In the effect cleanup, set `disposed = true`.
- [x] R1.2 A failed latest check enables the button (finding: a failed refresh keeps Run disabled). In `.catch`, after the guard from R1.1, call `setHasScripts(undefined)`.
- [x] R1.3 Disabling the button closes the menu (finding: the menu reopens by itself when scripts return). In `.then`, after the guard, compute `const found = catalog.groups.some((group) => group.scripts.length > 0)`. Call `setHasScripts(found)`. If `!found`, call `setOpen(false)`. Then delete `menuOpen`. Use `open` for `aria-expanded` and for rendering `RunMenu`.
- [x] R1.4 The focus test must prove a new check ran and set the state (finding: the test passes without any request after focus). In "a project without scripts has a disabled run button until a script appears" in `apps/desktop/tests/core/project-runs.spec.ts`, after the disabled checks and before the write, call `await slowMainIpc(rig.harness, { channels: [desktopIpc.listProjectScripts], hold: true })`. Then read `const before = await readMainIpcCalls(rig.harness, desktopIpc.listProjectScripts)` (import it from `../helpers/electron-app`). Write `package.json` and call `focusWindow`. Then `await waitForMainIpcCalls(rig.harness, desktopIpc.listProjectScripts, before + 1)` and assert the button is still disabled while the reply is held. Then `await releaseMainIpc(rig.harness, desktopIpc.listProjectScripts)`, and assert `toBeEnabled()` and opacity `"1"`. In `finally`, call `await releaseMainIpc(rig.harness).catch(() => undefined)` before `closeAnsweringQuit`, as "a reopened run menu lists its scripts after a dismissed load" does. Why it fails before the fix: a focus handler that does not call `listProjectScripts` never reaches `before + 1`. A handler that enables the button without a reply fails the "still disabled while held" check.
- [x] R1.5 Run the three scenario tests from the spec and the full `apps/desktop/tests/core/project-runs.spec.ts`. Also run the reviewer's repro once: `cd "<worktree>" && NODE_PATH="$PWD/node_modules" node --test /tmp/pi-pr72-review.Uji7QD/repro.cjs`. The first three tests and "the scenario assertions pass without a focus catalog request" must now behave as fixed.

Refuted findings: none.

## Review fix round 2

The remaining finding is accepted. Today the test counts every `listProjectScripts` call on the channel. The other open project (`runs-project`) has scripts. A focus check that reads that project's catalog also passes (mutant C). The test must wait for a call that asks for the empty project's workspace ID. It must release the held reply only after that call. No scenario text changes.

- [x] R2.1 In `wrapMainIpcChannels` in `apps/desktop/tests/helpers/electron-app.ts`, add the field `invokeArgs: unknown[][]` to the `Control` type and set it to `[]` in the `created` object. In the wrapped handler (`ipcMain.handle(name, async (...args) => {`), right after `created.invokeCount += 1;`, add `created.invokeArgs.push(args.slice(1));` (`args[0]` is the IPC event, so leave it out).
- [x] R2.2 Next to `readMainIpcCalls` in the same file, add and export `readMainIpcCallArgs(harness: DesktopHarness, channel: string): Promise<unknown[][]>`. It reads `__PI_TEST_IPC_INVOKE_CONTROL__[channel]?.invokeArgs` in `harness.electronApp.evaluate` and returns a copy, or `[]` when there is no control.
- [x] R2.3 In the test "a project without scripts has a disabled run button until a script appears" in `apps/desktop/tests/core/project-runs.spec.ts`:
  - Take `const emptyWorkspace = await waitForWorkspaceByPath(window, emptyPath)` (the helper already returns the record).
  - After `slowMainIpc(... hold: true)`, replace the count baseline with `const before = (await readMainIpcCallArgs(rig.harness, desktopIpc.listProjectScripts)).length`.
  - After the write and `focusWindow`, replace `waitForMainIpcCalls(... before + 1)` with `await expect.poll(async () => (await readMainIpcCallArgs(rig.harness, desktopIpc.listProjectScripts)).slice(before).some((args) => args[0] === emptyWorkspace.id)).toBe(true)`.
  - Keep the check that the button is still disabled while the reply is held. Keep the release, then `toBeEnabled()` and opacity `"1"`.
  - Remove the `waitForMainIpcCalls` and `readMainIpcCalls` imports if nothing else in the file uses them.
  - Why it fails on the mutants: mutant A sends no request, so the poll times out. Mutant B enables the button before the reply, so the held-reply check fails. Mutant C requests only `runs-project`, so no new call has the empty project's ID and the poll times out.
- [x] R2.4 Run the test on the real code; it passes. Then rerun it against each mutant with the reviewer's hook in `/tmp/pi-pr72-r1.qhFqw4/` (`mutate.cjs`, as used for `mutant-A.log`, `mutant-B.log` and `mutant-C-target.log`), once each with `PR72_MUTANT=A`, `PR72_MUTANT=B` and `PR72_MUTANT=C`. Each run must exit non-zero. Then run all of `apps/desktop/tests/core/project-runs.spec.ts` and `apps/desktop/tests/core/hydrate-recovery.spec.ts` (the other user of these IPC controls); all pass.

Refuted findings: none.
