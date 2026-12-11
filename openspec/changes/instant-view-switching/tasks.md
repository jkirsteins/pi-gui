# Tasks

All core commands below build first through `test:e2e:runner`. Run `pnpm install` in the worktree before the first check. Unit commands are `pnpm exec playwright test -c apps/desktop/playwright.config.ts <file> -g "<name>"`. Names, signatures and placement follow design.md "Decisions".

## 1. Latest-wins switching in the action helper

- [x] 1.1 In `apps/desktop/src/app/actions/action-tracker.ts`, add the optional third argument `options?: { readonly replacePending?: boolean }` to `begin`, which replaces a pending ticket as design.md "Latest wins in the shared action helper" says. In `use-desktop-actions.ts`, add `replacePending?: boolean` to `StateActionRequest` and pass it to `begin`. Verify the whole existing `apps/desktop/tests/unit/action-tracker.spec.ts` still passes.
- [x] 1.2 Add `ACTIVE_VIEW_KEY = "active-view"` to `action-keys.ts`, `activeViewPatch(view)` to `state-patches.ts`, and `apps/desktop/src/app/actions/view-switch.ts` with `SwitchView`, `createViewSwitch` and `useViewSwitch`. Write `apps/desktop/tests/unit/view-switch.spec.ts` first, with "rapid view switches end on the newest view", "a newer view from main wins once the switch settles" and "only the newest view switch reports its failure". Drive `createViewSwitch` with a real `createStateActionRunner` and a fresh `createActionTracker` (fake timers as in `action-tracker.spec.ts`). Back `addOptimistic`, `settleOptimistic` and `setSnapshot` with `reduceDesktopHydration` on a local model, read the shown view with `overlaidSnapshot`, and use a fake `setActiveView` that records each view and returns a promise the test resolves or rejects. Verify the three tests fail before `view-switch.ts` exists and pass after it.

## 2. Use the switcher for every renderer view switch

- [x] 2.1 In `App.tsx`, add `const switchView = useViewSwitch(api, runStateAction)` after `runStateAction`. Replace the `setActiveView` helper's body, `openSettings` and `handleTrySkill` with `switchView`. In `use-new-thread-controller.tsx`, add `switchView: SwitchView` to the input, call it in `openSurface` in place of `updateSnapshot`, and pass it from App. Verify that `rg -n "api.setActiveView" apps/desktop/src` lists only `view-switch.ts`, and that `pnpm --dir apps/desktop typecheck` passes.
- [x] 2.2 Write `apps/desktop/tests/core/instant-view-switching.spec.ts` with "views open at once and stay while main is held" and "the last view survives a restart", using `slowMainIpc` with `hold: true` on `desktopIpc.setActiveView`, `releaseMainIpc`, `waitForMainIpcCalls`, `readMainIpcCalls`, `emitTestSessionEvent` for the rename, and `getDesktopState` for main's view. For the first test, launch with `createBacklogFixture({ alphaThreads: [<two titles>] })` and `launchBacklogFixture(fixture, { repositories: [fixture.alpha] })` from `tests/helpers/backlog-fixtures.ts`, open one thread, and wait until `.sidebar__nav` has `data-backlog-state="ready"` before holding the view channel. For the restart, close the harness and launch again with the same user data folder, as `navigation.spec.ts` does. Use the page test ids `settings-surface`, `skills-surface`, `extensions-surface`, `scheduled-tasks-view`, `backlog-view`, `composer` and `new-thread-logo`, and click Backlog through `sidebar-backlog`. Verify both pass, and that the first fails when `switchView` is temporarily replaced with the old `updateSnapshot` call (revert the probe).

## 3. Report a failed switch

- [x] 3.1 Add `ViewSwitchErrorAlert` in `apps/desktop/src/app/actions/view-switch-error.tsx` and the `.view-switch-error` style in `apps/desktop/src/styles/actions.css`, as design.md "Where a failure shows" says. Render it in both App layouts next to `{commandPalette}`. Add "a failed view switch goes back and shows the error" to `instant-view-switching.spec.ts` (hold with `failWith: "forced view failure"`). Verify it passes.

## 4. Multiple windows

- [x] 4.1 Add "a view switch in one window leaves the other window's view" to `apps/desktop/tests/core/multi-window.spec.ts`, using its `openWindowViaShortcut` helper and the held view channel. Verify it passes, and that the rest of `multi-window.spec.ts` still passes.

## 5. Integration

- [x] 5.1 Run `sidebar-nav.spec.ts`, `navigation.spec.ts`, `scheduled-tasks.spec.ts`, `backlog-viewer.spec.ts`, `new-thread-composer.spec.ts`, `reopen-state.spec.ts` and `responsive-actions.spec.ts` in the core lane, and verify they pass.
- [x] 5.2 Run `openspec validate instant-view-switching --strict` and `pnpm check`, and verify both pass.
- [x] 5.3 Run `instant-view-switching.spec.ts` once with `PI_APP_TEST_MODE=foreground` on the visible Electron window, verify it passes, and save a screenshot of the Scheduled view shown while main is held and one of the failure alert, for the pull request.
