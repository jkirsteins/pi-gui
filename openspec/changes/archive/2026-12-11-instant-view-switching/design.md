# Design

## Context

See proposal.md for why. The design rests on these facts. I read all of them from the code on 2026-12-11.

- Every renderer view switch calls `updateSnapshot(setSnapshot, () => api.setActiveView(view))`. The screen changes only when main's answer is applied. Call sites: `App.tsx` `openSettings` (:475), the `setActiveView` helper (:667), `handleTrySkill` (:823), and `use-new-thread-controller.tsx` `openSurface` (:219). The helper at :667 feeds `openSkills`, `openExtensions`, the Settings page's Back and tab buttons (`secondary-surfaces.tsx` `onBack`, `onSelectView`), the sidebar Scheduled item (`onSetActiveView`), the command palette and shortcuts (`use-desktop-commands.ts` :468 `openScheduledTasks`), and the Backlog view (`use-backlog-integration.tsx` :88).
- Main handles the request in `register-desktop-ipc.ts` :539 with `run(...)`, which is `withActionErrorScope(() => windows.runStateAction(...))`. `runStateAction` uses the one `SerializedActionQueue` of `WindowOwner` (`window-owner.ts`). So main handles the requests of a window in the order they arrive, together with every other queued state request.
- `AppStore.setActiveView` (`app-store.ts` :2058) always raises `revision`, cancels pending dialogs when it leaves `threads`, marks the selected thread viewed when it enters `threads`, and schedules a UI state save. It does not use `withErrorHandling`, so a failure rejects the request.
- Main keeps one view per window in `WindowOwner.views` (`WindowViewState.activeView`). Before an action, `beginAction` copies the sender's view into the global state (`applyViewToStateOwner`). After it, `finishStateAction` stores the projected view for that window and pushes it. A push to any other window is projected with that window's own stored view (`pushState`). So each window gets its own `activeView`. The global `state.activeView` is the view of the window that acted last, and that is what `app-store-persistence.ts` saves.
- At startup main restores `persisted.activeView` (`app-store.ts` :3317). `startupSelection` overrides it only when the saved thread is archived.
- `revision` is one counter for the whole app state. Every push, every answer and every pull carries it. The renderer's hydration reducer (`desktop-app-state.ts`) never replaces the shown state with a lower revision (`mergeLiveSnapshot`).
- TASK-204.2 added optimistic overlays to the hydration model. `optimistic-added` adds a pure patch. The shown snapshot is `liveSnapshot` with every pending patch applied in start order (`overlaidSnapshot`). `action-settled` removes one patch and, in the same step, applies the answer under the revision guard. A failed action only removes its patch. `withLiveSnapshot` resets the transcript only when `selectedWorkspaceId` or `selectedSessionId` changes, so an overlay that changes only `activeView` does not touch the transcript logic.
- The shared runner `createStateActionRunner` (`use-desktop-actions.ts`) takes `{ key, label, run, optimistic }`. The tracker (`action-tracker.ts`) refuses a second `begin` for a pending key (returns `null`, the runner returns `skipped`). `settle` ignores a ticket whose `id` is not the key's current ticket.
- Pushes reach the renderer while a request is held. TASK-204.2 spike 2 showed this, and the core spec `state-pushes` relies on it.

## Spikes

Spike 1, run in `/tmp/spike-204-3` on 2026-12-11. I bundled the worktree's real `desktop-app-state.ts`, `action-tracker.ts` and `contracts/desktop-state.ts` with the repository's esbuild and drove the hydration reducer with view overlays (`(s) => ({ ...s, activeView: v })`). All 13 checks passed:

1. Full push with revision 1 and view `threads`. Overlays for `settings`, `skills` and `scheduled` were added in that order. The shown view was `settings`, `skills`, `scheduled` after each. A push with revision 2 and view `threads` arrived: the shown view stayed `scheduled`. The answers with revisions 3, 4 and 5 and views `settings`, `skills`, `scheduled` settled the overlays in order: the shown view stayed `scheduled` after each. At the end no overlay was left and the live view was `scheduled`.
2. Overlays for `settings` and `extensions`. `settings` answered with revision 6: the shown view stayed `extensions`. `extensions` failed (overlay removed, no state): the shown view became `settings`, which is main's view.
3. Overlay for `scheduled`. A push with revision 8 and view `new-thread` arrived: the shown view stayed `scheduled`. The answer with revision 7 settled: the revision guard dropped it and the shown view became `new-thread`.
4. Tracker: a `settle` with an old ticket id left the key pending. A second `begin` on the pending key returned `null` (skipped).

Conclusions: one overlay per switch, with the revision guard that exists today, gives "newest view wins while pending" and "main's newer view wins after it settles" with no change to the reducer. The tracker needs a way to replace a pending ticket, because a plain second `begin` is skipped and rapid switching would lose every switch after the first.

Facts 2 to 5 of Context are code reads, not spikes, because the code shows them directly: the queue, the per-window view map, the push projection and the restore at startup.

## Goals / Non-Goals

**Goals:**

- Every renderer view switch shows its view at once and still reaches main, through the shared action helper, so TASK-204.9's check sees no bypass.
- No flip back from older states. The newest switch wins. Main's own newer view still wins.
- A failed switch goes back to main's view and says why.
- No change to main, preload or the IPC contract.

**Non-Goals:**

- Thread and workspace selection (TASK-204.4). Selecting a thread still waits for main. See Risks for how the two meet.
- Sidebar and panel toggles (TASK-204.5).
- Main-side changes of the view (archive, new thread started, script runs, picking a folder). They keep working as today and still reach the window by push or answer.
- A pending indicator for view switches. The new view is already on screen, so there is nothing to wait for.

## Decisions

### One overlay per view switch

Each switch runs `runStateAction` with `optimistic: activeViewPatch(view)`. `activeViewPatch` lives in `state-patches.ts`: `(state) => state.activeView === view ? state : { ...state, activeView: view }`. The patch is pure and has no target that can disappear.

Spike 1 shows why this is enough. The newest overlay is applied last, so its view is shown. An older state from main (a push or an earlier answer) changes `liveSnapshot`, but the overlays still sit on top. When the last overlay settles, the shown view is whatever main's newest state says. Because main handles a window's requests in order, that is the newest switch, unless main changed the view itself afterwards, and then main's change wins, which is correct.

Alternative: a renderer-owned `activeView` that ignores main's value. It would need a rule to tell a stale echo from a real main-side change (archive, new thread, script run). Main has no per-request view sequence today, so this needs a new contract field and main changes. Rejected: the overlay plus the revision guard already decide this correctly (spike 1, case 3).

### "Latest wins" in the shared action helper

`ActionTracker.begin(key, label, options?: { readonly replacePending?: boolean })`. With `replacePending: true` and a pending ticket for `key`, `begin` clears the old ticket's indicator timer, makes a new ticket with a new id, sets the status to pending with the new label (indicator hidden), notifies, and returns the new ticket. Without the option, `begin` behaves as today. `settle` stays as it is: the old ticket's settle is ignored because its id no longer matches. So only the newest start can set the status to failed.

`StateActionRequest` gains `readonly replacePending?: boolean`, which the runner passes to `begin`. The runner still settles each request's own overlay with its own answer, so every overlay is removed exactly once. The runner returns each request's own outcome.

Alternative: one unique key per click (`active-view:<n>`). Failed statuses would pile up under keys nobody shows, and the error alert would have to search for the newest key. Rejected. Alternative: a key per view (`active-view:<view>`). Then settings -> skills -> settings would skip the third click while the first is pending, and the screen would end on `skills`. Rejected.

### The view switcher

New file `apps/desktop/src/app/actions/view-switch.ts`:

```ts
export type SwitchView = (view: AppView) => void;
export function createViewSwitch(deps: {
  readonly runStateAction: RunStateAction;
  readonly setActiveView: (view: AppView) => Promise<DesktopAppState>;
}): SwitchView;
export function useViewSwitch(
  api: PiDesktopApi | undefined,
  runStateAction: RunStateAction,
): SwitchView;
```

`createViewSwitch` keeps `newest: { view } | undefined`, the newest switch that is still pending. A switch to `newest.view` returns at once and sends nothing (the `action-feedback` rule that a pending action runs once). Otherwise it sets `newest` to a new object for this view and calls `runStateAction({ key: ACTIVE_VIEW_KEY, label: "", replacePending: true, optimistic: activeViewPatch(view), run: () => deps.setActiveView(view) })`. When that promise settles and `newest` is still this object, it sets `newest` to `undefined`. A switch while nothing is pending always sends, as today.

`useViewSwitch` returns `useMemo(() => api ? createViewSwitch({ runStateAction, setActiveView: (view) => api.setActiveView(view) }) : () => undefined, [api, runStateAction])`. Both inputs are stable for the window's life (`runStateAction` is a `useCallback` over stable callbacks), so `newest` survives re-renders. Each window has its own renderer, so `newest` is per window.

`ACTIVE_VIEW_KEY = "active-view"` goes in `action-keys.ts`.

### Call sites

- `App.tsx`: `const switchView = useViewSwitch(api, runStateAction);` right after `runStateAction` (:119). The `setActiveView` helper (:667) becomes `switchView`. `openSettings` (:475) and `handleTrySkill` (:823) call `switchView("settings")` and `switchView("threads")`. All the callers of the helper listed in Context then use the instant path unchanged.
- `use-new-thread-controller.tsx`: the input gains `readonly switchView: SwitchView`, and `openSurface` calls `switchView("new-thread")` in place of `updateSnapshot(...)`. App passes `switchView`.
- The Backlog view already calls App's helper, so it is instant with no change in its file. Scenario "views open at once and stay while main is held" covers it. That test launches with the existing backlog fixture (`createBacklogFixture` and `launchBacklogFixture` in `tests/helpers/backlog-fixtures.ts`), because the sidebar shows "Backlog" only for a project with a backlog. The fixture's fake `backlog` CLI answers the Backlog view's own requests, which the test does not hold.

### Where a failure shows

A view switch can start from the sidebar, the Settings page, the command palette, a shortcut or the Backlog view, and the failed view is gone from the screen when the alert shows. So the alert cannot sit under one control. A new component `ViewSwitchErrorAlert` in `apps/desktop/src/app/actions/view-switch-error.tsx` renders `<div className="view-switch-error"><ActionErrorAlert statuses={useActionStatuses([ACTIVE_VIEW_KEY])} /></div>`, or nothing when the key has not failed. App renders it in both layouts, next to `{commandPalette}`: in the Settings/Skills/Extensions branch and in the shell branch. `.view-switch-error` in `styles/actions.css` is `position: fixed`, at the top centre of the window, above the page content (`z-index` above the main content, below dialogs). The alert uses the existing `ActionErrorAlert`, so it has `role="alert"`, the message without Electron's prefix (`describeActionError`) and a Dismiss button. Starting another view switch clears it, because `begin` sets the key to pending.

On failure the overlay is removed, so the screen shows main's view for this window. That is the view before the click, or the view of a newer switch that already succeeded. This matches `action-feedback`: "When it fails, the app SHALL show main's current value again together with the inline error."

## Risks / Trade-offs

- [A thread selected while a view switch is pending] Selecting a thread still waits for main (TASK-204.4). Main handles the view request first, then the selection, so the screen ends on the thread, as today. Between the two answers the screen keeps the pending view. This is not worse than today, where nothing changed until both answered. TASK-204.4 makes selection instant and must then make a selection replace a pending view switch. This note belongs on TASK-204.4 in the backlog.
- [A test hold reorders requests] With only the view channel held, another request of the same window (for example a thread click) can run in main before the held view request. After release, main ends on the held view. This can only happen with a per-channel hold, not with a busy queue, because the real queue keeps arrival order. The scenarios avoid it.
- [The overlay hides a main-side view change while the switch is pending] For example, a thread is archived by another window while this window's switch waits. The window shows the main-side view only once its switch settles. The wait is as long as main is busy, and the end state is main's.
- [Two requests for the same view in a row, each sent after the first settled] Unchanged from today: main gets both. Only a click on the view of the newest pending switch is skipped.

## Migration Plan

Renderer only. No persisted data, contract or main change. Rollback is reverting the change.
