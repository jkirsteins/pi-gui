# Design

## Context

See proposal.md for why. The design rests on these facts. I read them from the code on 2026-12-11, at commit `8ec6aedc`.

- The sidebar toggle calls `setPrimarySidebarCollapsed` in `apps/desktop/src/app/use-desktop-commands.ts` (:178). It runs `updateSnapshot(setSnapshot, () => api.setSidebarCollapsed(collapsed))`, so the screen changes only when main answers. `togglePrimarySidebar` (the button, the shortcut and the menu command) and `collapsePrimarySidebar` (the narrow-window drawer, `App.tsx` :736) both call it. The new value is computed from `snapshot.sidebarCollapsed`, and `snapshot` is the shown state (`view.snapshot`, which has the optimistic overlays applied).
- `startRename` in `apps/desktop/src/features/threads/hooks/use-thread-actions.ts` (:151) opens the sidebar for a rename with `run(SIDEBAR_COLLAPSED_KEY, "", (api) => api.setSidebarCollapsed(false))`. That is a `runStateAction` with no overlay and no `replacePending`. So today a rename during a pending sidebar press is skipped by the tracker, and the sidebar shows only after main answers.
- The folder fold calls `setFolderCollapsed` in `apps/desktop/src/features/threads/sidebar.tsx` (:374), which runs `updateSnapshot(setSnapshot, () => api.setWorkspaceCollapsed(...))`. The folder rows call it with the opposite of the shown value. The rename reveal effect (:485) calls it to unfold a folded folder that holds the thread being renamed.
- The grouping control runs `runStateAction({ key: THREAD_GROUPING_KEY, label: "Changing grouping...", run })` (`sidebar.tsx` :763) with no overlay. The control is disabled while the key is pending (`busy={groupingBusy}`), and its error shows under the Threads section header (`threadsHeaderStatuses`).
- Main: `AppStore.setSidebarCollapsed`, `setThreadGrouping` and `setWorkspaceCollapsed` (`app-store.ts` :2079 to :2124) return the state unchanged when the value is already set; otherwise they raise `revision`, emit and call `schedulePersistUiState`. The IPC handlers (`register-desktop-ipc.ts` :548 to :560) use `run(...)`, which goes through the one `SerializedActionQueue` of `WindowOwner`. So main handles a window's requests in the order they arrive. The sidebar value is also kept per window (`WindowViewState.sidebarCollapsed`).
- TASK-204.2 and TASK-204.3 built what this change needs. `addOptimistic` / `settleOptimistic` and `overlaidSnapshot` (`desktop-app-state.ts`) show pure patches on top of the live state in start order, and drop a patch when its action settles. `mergeLiveSnapshot` never applies a state with a lower revision. `ActionTracker.begin(key, label, { replacePending: true })` replaces a pending ticket instead of skipping, and only the newest ticket can settle the key. `StateActionRequest.replacePending` passes it through `createStateActionRunner`.
- The side panel (`apps/desktop/src/features/workbench/use-workbench.ts`) keeps its layout in the renderer. `apply` changes `entry.view` and re-renders at once, then saves with `saveTaskWorkbenchTemplate`. While the layout read (`getTaskWorkbenchTemplate`) is pending, actions apply to the view at once and are queued; the read applies them and saves once.
- The test hook (`slowMainIpc` in `tests/helpers/electron-app.ts`) holds a call before main's handler runs. On release, held calls continue in the order they arrived. Other channels and pushes are not held.
- Existing restart tests already click the same controls: `sidebar-toggle.spec.ts` "toggles and persists the primary sidebar from the button and keyboard shortcut", `sidebar-folder-collapse.spec.ts` "folds a folder group from its row and keeps it folded across restart", and `workbench-tabs.spec.ts` "restores each task's tabs and draft through Settings, switching, and restart".

## Spikes

All spikes ran in throwaway copies of the worktree at `8ec6aedc` (`/tmp/spike-204-5` and `/tmp/spike-204-5-base`, made with `git archive`, `pnpm install`), on macOS, core lane, background mode, on 2026-12-11.

1. Baseline. With main's sidebar-collapse and folder-collapse handlers held, a click on a folder row left it unfolded (`aria-expanded="true"`) 500 ms after main received the call, and the sidebar toggle left the sidebar shown. After release both changed. So the sidebar and the folder wait for main today.
2. Side panel, current code. Holding the read and save handlers, then reloading the window so it reads the open thread's layout again: the top bar toggle showed the panel about 100 ms after the click (the click round trip included). The panel's own toggle hid it and the side panel shortcut showed it again, each within 1 s. No save was sent while the read was held. After the read was released with saves still held, the next toggle hid the panel at once, and main got 3 save calls. Without the reload, the read had already happened when the thread was created, because the window reads each thread's layout once. Conclusion: the side panel already meets the requirement. Only a test is needed.
3. Overlay plus `replacePending`, unit level, with the real `createStateActionRunner`, `createActionTracker` and `reduceDesktopHydration`. Three sidebar presses (hide, show, hide) before any answer: the shown value followed each press, and main received hide, show, hide. A pushed state with revision 2, the old sidebar value and a new grouping: the shown sidebar stayed hidden and the new grouping was shown. Answers with revisions 3, 4, 5 in order: the shown sidebar stayed hidden after each, no overlay was left, and the key was idle. Failure: two presses, the older one rejected: nothing failed and the newest value stayed. Then the newest one rejected: the shown value became main's value and the key failed with the message without Electron's prefix. A press after a success, then a failure: the shown value went back to the succeeded value. With `replacePending` removed from the sidebar request, the test failed (the second press was skipped). Conclusion: no change to the state layer or the tracker is needed.
4. Prototype of this design in `/tmp/spike-204-5` (the request builders, the three call sites, the window alert). Core flows, each passed:
   - With sidebar and folder handlers held: sidebar shortcut, rename shortcut (sidebar and rename field shown at once), Escape, three folder clicks, sidebar shortcut. Each step showed at once. Main's state was unchanged while held. After release main had been called 3 times for each and ended folded and collapsed.
   - With both handlers held: a `sessionUpdated` rename in another project showed while the folder stayed folded, and a rename of the open thread showed in the header while the sidebar stayed hidden.
   - Failures: the folder unfolded again with the alert directly under the folder row, and the sidebar showed again with the alert in the window alert; Dismiss removed it.
   - Grouping: Workspace showed at once (no `.recency-thread-group` left) with the control disabled; a forced failure showed Time again with the alert directly under the Threads section header.
   - Restart: folder, side panel and sidebar toggled with their handlers held, released, quit, restart: sidebar hidden, panel shown, folder folded.
   - Button and drawer: with the sidebar-collapse handler held, two clicks on the sidebar toggle button hid and showed the sidebar at once. After a resize to 560 px the shown sidebar became a drawer with its backdrop. Escape closed it, the button opened it and a click on the backdrop closed it, each at once. Main's state kept the sidebar shown while held. After release main had been called 5 times and ended collapsed. (A first run failed at the second button click because a probe from spike 3 had removed `replacePending` from the prototype builder; with it restored the flow passed. This is one more proof that `replacePending` is required.)
5. Existing specs on the prototype: `responsive-actions`, `sidebar-toggle`, `sidebar-folder-collapse`, `slow-main-hook`, `sidebar-drawer`, `collapsed-folder-activity` and `workbench-tabs`, 47 tests. Two failed. "a failed show-sidebar request shows its error under the header" failed as expected, because the sidebar error moves to the window alert (task 3.2 changes that test). `workbench-tabs.spec.ts` "restores each task's tabs and draft through Settings, switching, and restart" failed at line 278 (Settings shortcut while the Terminal tool has focus). It also failed in 3 of 4 runs on the untouched base copy, so it is an existing flake and not caused by this change. For that reason the restart scenario of this change has its own test and does not rely on that test.

## Goals / Non-Goals

**Goals:**

- The sidebar, folder and side panel toggles change the screen at once on every press, with main held.
- The newest press wins, also against older answers and pushes. A failure goes back to main's value and says why, where the user can see it.
- The grouping switch shows the new grouping at once and goes back on failure.
- Every write goes through the shared action helper, so TASK-204.9's check sees no bypass.
- No change to main, preload, the IPC contract or persistence.

**Non-Goals:**

- A busy mark or pending indicator on the sidebar, folder and side panel toggles. The change is already on screen, so there is nothing to wait for. View switching made the same choice. The grouping control keeps its indicator.
- `newSidePanelTab` (Cmd/Ctrl+T, "Add tab") still does nothing while the thread's layout read is pending (`use-desktop-commands.ts` :154 checks `workbench.ready`). It opens a chooser, it is not a toggle, and the read is short unless main is busy. Left as is.
- Other actions of sibling subtasks (composer, settings, slash menu, new thread, scheduled, view switching, thread selection, the static check).

## Decisions

### One overlay per press, with "latest wins"

Each sidebar and folder press runs `runStateAction` with an optimistic patch and `replacePending: true`. Spike 3 shows why this is enough. The newest overlay is applied last, so its value is shown. An older answer or a push changes the live state, but the newer overlays stay on top. When the last overlay settles, the shown value is main's newest state. Main handles a window's requests in order, so that is the newest press. The tracker lets only the newest ticket settle the key, so an older failure shows nothing.

This does not break the `action-feedback` rule "A pending action runs once". That spec defines two starts as "the same action" when they ask main for the same change. A press of a toggle asks for the opposite of the shown value, so two presses in a row ask for different changes. Every caller already asks for the opposite of the shown value: the toggle and the folder row compute it from the shown state, the drawer collapses only a shown sidebar, and the rename paths open only a hidden sidebar or a folded folder.

Alternative: a renderer-owned layout state that ignores main. Rejected. The overlay already gives the right result (spike 3), and main must stay the owner because it persists the values and projects the sidebar per window.

### Request builders

New file `apps/desktop/src/app/actions/layout-toggles.ts`:

```ts
export function sidebarCollapsedRequest(
  api: Pick<PiDesktopApi, "setSidebarCollapsed">,
  collapsed: boolean,
): StateActionRequest;
// { key: SIDEBAR_COLLAPSED_KEY, label: "", replacePending: true,
//   optimistic: sidebarCollapsedPatch(collapsed), run: () => api.setSidebarCollapsed(collapsed) }

export function workspaceCollapsedRequest(
  api: Pick<PiDesktopApi, "setWorkspaceCollapsed">,
  workspaceId: string,
  collapsed: boolean,
): StateActionRequest;
// { key: workspaceCollapseKey(workspaceId), label: "", replacePending: true,
//   optimistic: workspaceCollapsedPatch(workspaceId, collapsed),
//   run: () => api.setWorkspaceCollapsed(workspaceId, collapsed) }

export function threadGroupingRequest(
  api: Pick<PiDesktopApi, "setThreadGrouping">,
  grouping: ThreadGrouping,
): StateActionRequest;
// { key: THREAD_GROUPING_KEY, label: "Changing grouping...",
//   optimistic: threadGroupingPatch(grouping), run: () => api.setThreadGrouping(grouping) }
```

The grouping request has no `replacePending`. The control is disabled while it is pending, as pin is, so the existing "runs once" behaviour stays.

New patches in `apps/desktop/src/app/actions/state-patches.ts`, each returning the same state object when the value is already set:

- `sidebarCollapsedPatch(collapsed)`: sets `sidebarCollapsed`.
- `workspaceCollapsedPatch(workspaceId, collapsed)`: adds `workspaceId` to the end of `collapsedWorkspaceIds` or removes it. Main uses a `Set` and spreads it, so the order matches for adds.
- `threadGroupingPatch(grouping)`: sets `threadGrouping`.

New key in `action-keys.ts`: `workspaceCollapseKey = (workspaceId: string) => \`workspace-collapse:${workspaceId}\``. One key per folder, so presses on different folders do not replace each other.

### Call sites

- `use-desktop-commands.ts`: `DesktopCommandsInput` gains `readonly runStateAction: RunStateAction`. `App.tsx` passes its `runStateAction`. `sidebarToggleStateRef` holds `runStateAction` too. `setPrimarySidebarCollapsed` keeps its `canTogglePrimarySidebar` check and runs `void runStateAction(sidebarCollapsedRequest(sidebarApi, collapsed)).catch(logUnexpectedActionError)`. The `updateSnapshot` import stays, because `pickWorkspace` (:451) still uses it.
- `use-thread-actions.ts`: `startRename` runs `void runStateAction(sidebarCollapsedRequest(api, false)).catch(logUnexpectedActionError)` when `sidebarCollapsed` and `api` is set. The `SIDEBAR_COLLAPSED_KEY` import goes if nothing else uses it. Both sidebar writers now use the same key and `replacePending`, so a rename during a pending sidebar press replaces it instead of being skipped (spike 4, first flow).
- `sidebar.tsx`: `setFolderCollapsed` runs `void runStateAction(workspaceCollapsedRequest(api, workspaceId, collapsed)).catch(logUnexpectedActionError)`. The grouping control's `onChange` runs `void runStateAction(threadGroupingRequest(api, grouping)).catch(logUnexpectedActionError)`. `Sidebar` keeps its `setSnapshot` and `updateSnapshot` props, because other code in the file still uses them (:413, :655).

### Where a failure shows

- Folder: directly under the folder row. `WorkspaceFolderContent` reads `const collapseStatuses = useActionStatuses([workspaceCollapseKey(workspace.id)])` and passes `[...folderStatuses, ...collapseStatuses]` to its existing `ActionErrorAlert` (:1342). The folder row is shown whether the folder is folded or not, so the alert is visible after the rollback. The collapse key is not added to `workspaceActionKeys`, so the row gets no busy mark, no indicator and no disabled menu item from a fold.
- Sidebar: at the top of the window, in every view. The sidebar toggle is shown in the threads, run, new-thread, scheduled and backlog views. The header error strip (`ChatHeaderActionError`) exists only for an open thread in the threads view, and the sidebar itself is gone when a failed "show" rolls back. The window alert that view switches already use is fixed at the top of the window and is rendered in both App layouts, so it is visible in every case. `apps/desktop/src/app/actions/view-switch-error.tsx` becomes `apps/desktop/src/app/actions/window-action-error.tsx` with the component `WindowActionErrorAlert`. It reads `useActionStatuses([ACTIVE_VIEW_KEY, SIDEBAR_COLLAPSED_KEY])`, returns `null` when none has failed, and otherwise renders `<div className="window-action-error" data-testid="window-action-errors"><ActionErrorAlert statuses={statuses} /></div>`. The CSS class `.view-switch-error` in `styles/actions.css` is renamed to `.window-action-error` with no other change. `ChatHeaderActionError` drops `SIDEBAR_COLLAPSED_KEY`, so the sidebar error shows once. This also covers a failed "open the sidebar for a rename".
- Grouping: under the Threads section header, as today.

## Risks / Trade-offs

- [A test hold reorders requests] With only one channel held, a request of another channel can run in main before the held one. The scenarios hold only toggle channels and do not depend on order across channels.
- [A main-side change of a toggle is hidden while a press waits] For example, main unfolds a folder when the user starts a thread in it. If a fold press for that folder is pending at that moment, the window shows the press's value until it settles, and then main's newest state. The end state is main's.
- [Overlays pile up under fast pressing] Each press adds one overlay until its answer comes. The patches are small and the overlay result is cached per state. A slow main with dozens of presses only costs a few object spreads per render.
- [The sidebar error moves from the header to the window alert] The existing core test "a failed show-sidebar request shows its error under the header" checks the header. It is not part of any spec. Task 3.2 changes it to check the window alert.

## Migration Plan

Renderer only. No persisted data, contract or main change. Rollback is reverting the change.
