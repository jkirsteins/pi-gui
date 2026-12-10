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
