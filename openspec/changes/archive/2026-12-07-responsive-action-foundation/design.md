# Design

## Context

See proposal.md for why. Facts the design rests on, all read from the code on 2026-12-07:

- Renderer actions call `updateSnapshot(setSnapshot, () => api.x(...))` (`apps/desktop/src/app/desktop-app-state.ts:556`). It awaits main, applies the returned `DesktopAppState` through `applySnapshotIfNewer` (drops an answer whose `revision` is lower than the shown one), and on rejection writes the message into the snapshot's `lastError` and rethrows. There is no pending state.
- `setSnapshot` patches `liveSnapshot` in the hydration model (`state-patched` event). Pushed states (`state-pushed`) replace it when their revision is not lower.
- Main runs almost every state request through `windows.runStateAction` (`electron/windows/window-owner.ts:255`), which uses one `SerializedActionQueue` (`electron/windows/action-queue.ts`, `tail.then(action)`). Requests are registered in one function, `registerDesktopIpc` (`electron/ipc/register-desktop-ipc.ts`, 117 `ipcMain.handle`/`on` calls) plus `mainFrameHandler`.
- Most store actions do not reject. `withErrorHandling` catches and calls `withError`, which sets `state.lastError`, bumps `revision` and resolves (`electron/application/app-store.ts:4774`). Actions that change nothing (`setThreadGrouping` with the same value, `markSessionRead` on a read thread, a cancelled folder picker) resolve with `structuredClone(this.state)`, which still carries any old `lastError`. Only argument validation (`expect*`) rejects.
- Test-only hooks exist in two forms. (1) `globalThis.__PI_APP_TEST_HOOKS` in `electron/main.ts:1214`, installed when `PI_APP_TEST_MODE` is set. (2) `installIpcInvokeControl` in `tests/helpers/electron-app.ts:2138`, which replaces a handler from the test process through `electronApp.evaluate` and Electron's `ipcMain._invokeHandlers`, with modes passthrough, reject, replace and record and an invoke count. Form (2) needs no app code; `hydrate-recovery.spec.ts` and `window-controls.spec.ts` use it.
- Menus close when an item runs: `runWorkspaceMenuAction` calls `setWorkspaceMenuId(null)`, and `actionsFor` wraps every thread action with `setOpenMenu(null)`. The same thread action list feeds the sidebar right-click menu, the header "Thread actions" menu, the command palette and the Shift+Cmd+R / Shift+Cmd+A shortcuts (`use-desktop-commands.ts:244` -> `runThreadAction`). So a pending indicator cannot live in the menu; it has to live on the row (or header) the action changes.
- Sidebar thread rows (`sidebar.tsx` `ThreadRow`, `.session-row`) have a trailing area with time, Pin and Archive buttons. Folder rows (`.workspace-row`) have a trailing actions area. Both are followed by an optional rename form, which is where an inline error line fits.
- The sidebar's drag reorder already applies an optimistic change by patching `liveSnapshot` directly (`applyOptimisticReorder`, `sidebar.tsx:446`). A pushed state that arrives before main runs the reorder replaces that patch.

## Spikes

Run in `/tmp/spike-204-2` with the repository's Electron 37.10.3 and Playwright 1.58.2 (`_electron.launch`), on a minimal app with the same queue shape as `SerializedActionQueue`.

1. Test-side control over every handler. From `electronApp.evaluate`, every entry of `ipcMain._invokeHandlers` was removed and re-registered behind a wrapper with per-channel delay, hold, fail and count. Result: all 4 channels wrapped. A 400 ms delay made an invoke take 438 ms. A held call stayed pending until released. A forced failure rejected in the renderer with exactly `Error invoking remote method 'ok': Error: forced-failure-sentinel`. Conclusion: one helper can slow, hold or fail any or all channels with no app code, and the renderer must strip that prefix before showing the message.
2. Pushes during a held call. With `ok` held, a fast `bump` call made main push state revision 2; the renderer received the push and `bump`'s answer while `ok` was still pending, and `ok` answered revision 3 only after release. Conclusion: in real use, newer states reach the renderer while an action is in flight, so an optimistic value written into `liveSnapshot` would be overwritten (the drag-reorder weakness above). Optimistic values must sit on top of the live state instead.
3. Error attribution with `AsyncLocalStorage`. Each request ran `als.run(ctx, () => enqueue(action))`; `withError` pushed its message into `als.getStore()`. Four concurrent requests (fail A, ok, fail C, no-op) answered `boom-A`, none, `boom-C`, none, while the no-op's state still held `lastError: "boom-C"`. A `withError` fired from a timer created outside any request during a request was not attributed. Conclusion: attribution is exact under the serial queue, and the `lastError` heuristic used today would have reported the no-op as failed.
4. A real main failure reachable from the UI. "Create permanent worktree" is offered for every non-worktree folder (`sidebar.tsx` folder menu). In a folder made like `makeWorkspace` (`mktemp -d`), `git -C <dir> rev-parse --show-toplevel` exits 128 ("not a git repository"), which is the first call of `WorktreeManager.createWorktree` (`resolveRepositoryRoot`), inside `withErrorHandling`. Conclusion: this gives a core e2e failure that goes through `withError` with no test hook, so the attribution path is tested end to end.
5. Orphan worktree removal (TASK-210), read from the code and seen in the real app. `listFolders` (`src/features/threads/thread-groups.ts`) gives a worktree its own folder row only when its project is gone, and `sidebar.tsx` offers "Remove worktree" only on that row (`linkedWorktree`). Removing a project deletes only its workspace catalog entry (`SessionSupervisor.removeWorkspace`). Its worktree catalog entries stay, keyed by the removed project's id, so `buildWorktreeRecords` still reports the worktree with `rootWorkspaceId` = the removed project. The renderer then calls `removeWorktree({ workspaceId: <removed project>, worktreeId })`. Main's first step, `store.workspaceRefFromState(input.workspaceId)`, finds nothing and returns `withError("Unknown workspace: ...")`. The implementer's core test for the old scenario order showed exactly that alert on the orphan row (review log, PR #47). Conclusion: the action can never succeed today, and the fix must not need the project to be in the app.
6. Finding the repository from the worktree itself. In `/tmp/spike-210.*`, after `git init`, a commit and `git worktree add -b pi/wt-spike <wt>`: `git -C <wt> rev-parse --show-toplevel` returns the worktree path, not the project, so the existing `resolveRepositoryRoot(<worktree>)` would be wrong. `git -C <wt> rev-parse --path-format=absolute --git-common-dir` returns `<project>/.git`, and its parent is the project. `git -C <project> worktree remove <wt>` then exits 0, the folder is gone, `git worktree list` shows only the main checkout, and the `pi/wt-spike` branch remains. The manager deletes that branch itself (`deleteAppWorktreeBranch`). Conclusion: the project can be found from the worktree's own path with no app state, and the existing `WorktreeManager.removeWorktree` can run unchanged once it gets a ref with that path.

## Goals / Non-Goals

**Goals:**

- One API for all 68 `updateSnapshot` call sites, proven on the 10 thread, project and sidebar sites here, so TASK-204.3 to 204.8 only migrate.
- Exact failure reporting per request, including failures main reports in its state.
- A slow-main control that later subtasks reuse unchanged, including TASK-204.9's "2 s on every handler" run.

**Non-Goals:**

- Renderer-owned view, selection and panel state (TASK-204.3, 204.4, 204.5). Overlays in this change never touch `activeView`, `selectedWorkspaceId`, `selectedSessionId`, `sidebarCollapsed` or `collapsedWorkspaceIds`, because the transcript hydration logic (`withLiveSnapshot`) keys off the live selection.
- Removing the global `lastError` banner. Main still sets it; migrated actions additionally show their error inline.
- Migrating `applyOptimisticReorder` and `use-tree-fork-modals.tsx` (they call `applySnapshotIfNewer` directly); listed in the survey for later.
- A static check against bypassing the helper (TASK-204.9).

## Decisions

### A framework-free action tracker plus thin React hooks

`apps/desktop/src/app/actions/action-tracker.ts` holds per-identity status and knows nothing about React or IPC:

```ts
type ActionStatus =
  | { phase: "idle" }
  | { phase: "pending"; label: string; indicatorVisible: boolean }
  | { phase: "failed"; error: string };
createActionTracker({ indicatorDelayMs = 150, timers = { set, clear } })
  .begin(key, label): ActionTicket | null   // null when key is already pending
  .settle(ticket, { ok: true } | { ok: false, error })
  .status(key) / .dismiss(key) / .subscribe(listener)
```

The injected timers let unit tests drive the 150 ms delay without waiting. `begin` checks and marks the key synchronously, so de-duplication does not depend on React re-rendering a disabled button in time (a double click's two events can arrive before the next render).

`apps/desktop/src/app/actions/use-desktop-actions.ts` exposes:

```ts
runStateAction({
  key, label,
  run: () => Promise<DesktopAppState>,          // may await several calls
  optimistic?: (state: DesktopAppState) => DesktopAppState,
}): Promise<ActionOutcome>
useActionStatus(key): ActionStatus              // useSyncExternalStore over the tracker
type ActionOutcome =
  | { kind: "skipped" }
  | { kind: "succeeded"; state: DesktopAppState }
  | { kind: "failed"; error: string; state?: DesktopAppState };
```

`runStateAction` never rejects. A caller that must keep work on failure checks `outcome.kind` (send keeps its draft: `failed` -> restore the previous draft, using `outcome.state.composerDraft` when main handed the text back). A generic `runAction<T>` with the same lifecycle and no snapshot handling covers calls that return something other than app state (for example `probeCustomProviderModels`, `openWorkspaceInFinder`). Presentational pieces `ActionPendingIndicator` (spinner + `role="status"` with the label as its name, rendered only when `indicatorVisible`) and `ActionErrorAlert` (`role="alert"`, message, Dismiss) keep the look identical everywhere.

Alternatives: React 19 `useActionState`/`useOptimistic` are per component, so a pending archive started from the header menu could not show on the sidebar row, and `useOptimistic` resets when the transition ends rather than when the newer state lands. Rejected. An outcome that rejects on failure (like `updateSnapshot`) was rejected because every fire-and-forget caller then needs a `.catch` just to silence it.

### Identity keys

One action per key may be pending. Keys name the change and its target, so opposite toggles on one target share a key and cannot race:

| Action                                             | Key                            | Kind                  | Progress text                      |
| -------------------------------------------------- | ------------------------------ | --------------------- | ---------------------------------- |
| Thread rename                                      | `thread-rename:<ws>:<id>`      | optimistic            | Renaming...                        |
| Pin / unpin                                        | `thread-pin:<ws>:<id>`         | optimistic            | Pinning... / Unpinning...          |
| Archive / restore                                  | `thread-archive:<ws>:<id>`     | pending               | Archiving... / Restoring...        |
| Mark as read                                       | `thread-read:<ws>:<id>`        | pending               | Marking as read...                 |
| Show sidebar before rename                         | `sidebar-collapsed`            | pending, no indicator | -                                  |
| Project rename                                     | `workspace-rename:<ws>`        | optimistic            | Renaming...                        |
| Project remove                                     | `workspace-remove:<ws>`        | pending               | Removing...                        |
| Hide icon / detect icon                            | `workspace-icon:<ws>`          | pending               | Hiding icon... / Detecting icon... |
| Create worktree                                    | `worktree-create:<ws>`         | pending               | Creating worktree...               |
| Remove worktree                                    | `worktree-remove:<worktreeId>` | pending               | Removing worktree...               |
| Thread grouping                                    | `thread-grouping`              | pending               | Changing grouping...               |
| Open folder (both buttons, later the menu command) | `pick-workspace`               | pending               | Opening folder...                  |

While a key is pending the matching menu item, row button or control is `disabled`; the thread rename item stays disabled so a second rename cannot be typed and silently dropped. Thread grouping is pending-only because the user listed exactly which actions are optimistic; it is a pure view preference and a candidate for TASK-204.5.

### Optimistic overlays live in the hydration model

The hydration model gains `optimistic: readonly { id: number; patch: (s: DesktopAppState) => DesktopAppState }[]`. The snapshot every component reads (`useDesktopAppState().snapshot` and `view.snapshot`) is `liveSnapshot` with the patches applied in start order, memoised on `(liveSnapshot, optimistic)`. New reducer events: `optimistic-added`, and `action-settled { id, state? }`, which in one reducer step applies `state` with the same revision guard as `applySnapshotIfNewer` (after dropping `actionError`) and removes the patch. On failure the patch is just removed, so the shown value falls back to whatever main holds now; there is no saved "old value" that could itself be stale. `setSnapshot((current) => ...)` keeps receiving the raw `liveSnapshot`, so existing callers never see or persist overlays.

Patches must be pure and tolerate a missing target (thread or project gone -> return the state unchanged), because they re-run on every new live state. Small helpers `patchSession(target, fn)` and `patchWorkspace(id, fn)` keep them short. Pin mirrors main's rule: set `pinnedAt` (now, or undefined) and put the key first in, or remove it from, `pinnedSessionOrder`.

Alternative: patch `liveSnapshot` and roll back by restoring the old field, as `applyOptimisticReorder` does. Spike 2 shows a push can land in between, which undoes the optimistic value while pending and makes the rollback restore a value that may no longer be main's. Rejected.

### Main marks the answer of the request that failed

New `electron/application/action-error-scope.ts`: an `AsyncLocalStorage<string[]>`, `recordActionError(message)` (called by `withError` and `withSessionError`), and `withActionErrorScope(action)` that runs `action` in a fresh scope and returns `{ ...state, actionError: last }` when the scope recorded an error. `register-desktop-ipc.ts` applies it in its `run` and `immediate` helpers and in the `pickWorkspace` handler, outside `runStateAction`, so the mark is added after the window projection and never reaches stored or pushed state. `contracts/desktop-state.ts` documents `actionError?: string` as "set only on a request's answer". `applySnapshotIfNewer` drops it so unmigrated `updateSnapshot` callers never store it.

Alternatives: (a) treat any `lastError` in the answer as failure, which is today's convention in `secondary-surfaces.tsx` and the scheduled-task editor; spike 3 shows it misreports no-op requests and a cancelled folder picker. (b) compare `lastError` or `revision` before and after; a repeated identical failure, or a concurrent push, defeats both. (c) change every handler to return `{ state, error }`; correct but touches all 118 handlers and the preload API for no gain over the scope.

### The slow-main control is a test helper, not app code

Extend `tests/helpers/electron-app.ts` next to `installIpcInvokeControl`, using the same global (`__PI_TEST_IPC_INVOKE_CONTROL__`) and the same `_invokeHandlers` technique:

```ts
slowMainIpc(harness, { channels: readonly string[] | "all", delayMs?, hold?, failWith? })
releaseMainIpc(harness, channel?)        // releases held calls
waitForMainIpcCalls(harness, channel, n) // polls the recorded count
readMainIpcCalls(harness, channel)
clearSlowMainIpc(harness)                // restores the original handlers
```

`"all"` wraps every channel registered at install time (all are registered at startup). Hold waits on a promise the test resolves, so tests assert the pending state without racing a wall-clock deadline (tests/AGENTS.md); `delayMs` is for whole-flow runs such as TASK-204.9, where tests assert only lower bounds. The existing `installIpcInvokeControl` modes keep working on the same control object.

Alternative: a `__PI_APP_TEST_HOOKS.setIpcLatency` in `main.ts` gated on `PI_APP_TEST_MODE`. It would put a latency switch into shipped main code, behind an environment variable a user could set, and needs a wrapper around every `ipcMain.handle` in product code. The test-side control is inert in production by construction: the app has no code for it, and `electronApp.evaluate` needs a Playwright-launched app.

### Where feedback shows

- Thread actions: indicator in the thread row's trailing area (replacing the time while visible), `aria-busy` on the row, inline alert directly under the row (after the rename form if open). For the open thread the header's "Thread actions" button also gets `aria-busy` and the indicator, and the alert shows under the header, so header and shortcut actions give feedback with the sidebar hidden.
- Project actions: indicator in the folder row's actions area, alert under the folder row; remove worktree uses the worktree's own folder row.
- Grouping control and both Open folder buttons: the control is disabled and shows the indicator; the alert shows under the Threads section header.
- Errors clear on Dismiss or when the same key starts again.
- New strings go through the existing i18n helper where the surrounding code already uses it.

### Removing an orphan worktree (TASK-210)

The user chose to fix TASK-210 in this change, because the "Remove worktree" progress scenario has to finish with a real removal.

In `removeWorktree` (`electron/workspace/app-store-worktree.ts`):

- When `workspaceRefFromState(input.workspaceId)` finds the project, nothing changes.
- When it does not, main reads the worktree's catalog entry (`catalogStore.worktrees.getWorktree(input.worktreeId)`). It accepts the request only if that entry exists, is `kind: "linked"` and its `workspaceId` equals `input.workspaceId`; otherwise it keeps the "Unknown workspace" error. The project's ref is `{ workspaceId: input.workspaceId, path: <parent of the worktree's --git-common-dir> }`, found by a small exported helper next to `resolveRepositoryRoot` in `worktree-manager.ts` (spike 6). `WorktreeManager.removeWorktree` then runs unchanged, including its "only worktrees created by pi-gui" guard (`isAppWorktreePath` plus a `pi/*` branch) and the branch deletion.
- After removal, `driver.removeWorkspace(worktree.path)` removes the orphan's workspace as today.
- Selection: today, when the removed worktree was selected, the selection falls back to `input.workspaceId`. For an orphan that is the removed project, so the fallback uses `fallbackSelectionAfterWorkspaceRemoval` instead (the first remaining folder, or none).

The manager's refresh after removal rewrites the catalog entries keyed by the removed project's id: a `primary` entry, which creates no row (`buildWorktreeRecords` keeps only `linked` entries, and rows come from the workspace catalog), plus the repository's other pi-gui worktrees, which were already listed there as orphans. So nothing new appears in the sidebar.

Alternatives: (a) take the project path from the worktree's catalog entry or from `input.workspaceId` treated as a path. Workspace ids are paths today, but nothing promises that, and a git lookup from the worktree is the source of truth. Rejected. (b) Hide "Remove worktree" on orphan rows. That leaves the user no way to delete the folder from the app, and the user asked for the fix. Rejected.

## Call-site survey

68 calls of `updateSnapshot(setSnapshot, ...)` in 10 files (the brief's 69 counted the definition). Patterns:

| Pattern                                                                                                   | What the caller needs                           | How the API covers it                                                                         |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------- |
| P1 fire-and-forget, logs on error                                                                         | nothing after the call                          | `void runStateAction({ key, label, run })`; the tracker shows pending and the error           |
| P2 success-only follow-up (focus composer, reset a form, set the draft from the answer)                   | the answer on success                           | `if (outcome.kind === "succeeded") ... outcome.state`                                         |
| P3 form reads `state.lastError` from the answer                                                           | the error text for this request                 | `outcome.kind === "failed" ? outcome.error : undefined` (exact via `actionError`)             |
| P4 must keep user input on failure (send)                                                                 | to know it failed, and main's handed-back draft | `outcome.kind === "failed"`; `outcome.state?.composerDraft`                                   |
| P5 composite (two calls in one action)                                                                    | one lifecycle for both                          | `run` awaits both and returns the last state                                                  |
| P6 returns a promise to its caller                                                                        | awaitable completion                            | return the `runStateAction` promise, mapped                                                   |
| P7 action chosen at runtime                                                                               | a closure                                       | `run` is a closure                                                                            |
| P8 pure UI state sent to main first                                                                       | instant change                                  | owned by 204.3/204.4/204.5; overlays are the interim tool, renderer-owned state the end state |
| P9 native dialog or long external flow behind the call (folder picker, attachment picker, provider login) | de-dup while the dialog is open, progress text  | pending with a shared key across all entry points                                             |
| P10 outside `updateSnapshot` (drag reorder, tree fork modals)                                             | optimistic or pending                           | overlays and `runStateAction`; later                                                          |

| File                                                       | Count | Calls (line)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Patterns                                     | Owner                           |
| ---------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | ------------------------------- |
| `src/app/App.tsx`                                          | 10    | setActiveView 468, 671, 818; selectSession 831; setExtensionEnabled 523; setSessionModel 795; setSessionThinkingLevel 806; respondToHostUiRequest 847; beginScheduledTaskInterview 878; create/updateScheduledTask 890                                                                                                                                                                                                                                                               | P8 (4), P6, P1 (2), P2, P1, P3+P7            | 204.3 (3), 204.4 (1), 204.8 (6) |
| `src/app/secondary-surfaces.tsx`                           | 20    | setDefaultModel, setDefaultThinkingLevel, setEnableSkillCommands, setScopedModelPatterns, setModelSettingsScopeMode, loginProvider, logoutProvider (130-199); setProviderApiKey, logoutProvider, setCustomProvider, deleteCustomProvider, updateSettingsWorkspace for 5 MCP actions (209-253); setSkillEnabled, setExtensionEnabled, setThemeMode, setThemePresetId, setNotificationPreferences, setIntegratedTerminalShell (278-339); refreshRuntime 431, setEnableTransparency 489 | P1 (15, login is P9), P3 (5), P7             | 204.7                           |
| `src/app/use-desktop-commands.ts`                          | 2     | setSidebarCollapsed 184; pickWorkspace 451                                                                                                                                                                                                                                                                                                                                                                                                                                           | P8, P9 (key `pick-workspace`)                | 204.5, 204.8                    |
| `src/features/conversation/hooks/use-session-composer.tsx` | 11    | cancelCurrentRun 96; submitComposer 166; pickComposerAttachments 197; removeComposerAttachment 208; edit/cancelQueuedComposerEdit 220, 234; remove/steerQueuedComposerMessage 248, 259; addComposerAttachments 301, 348, 370                                                                                                                                                                                                                                                         | P1, P4, P9, P1, P2 (2), P1 (2), P1 (3)       | 204.6                           |
| `src/features/conversation/hooks/use-slash-menu.tsx`       | 5     | submitComposer 305; draft+setSessionModel 357; draft+setSessionThinkingLevel 377; loginProvider 400; logoutProvider 420                                                                                                                                                                                                                                                                                                                                                              | P2, P5 (2), P2+P9, P2                        | 204.8                           |
| `src/features/scheduled-tasks/scheduled-tasks-view.tsx`    | 3     | updateScheduledTask active/paused 177, 192; deleteScheduledTask 217                                                                                                                                                                                                                                                                                                                                                                                                                  | P1                                           | 204.8                           |
| `src/features/threads/hooks/use-new-thread-controller.tsx` | 5     | setActiveView 200; loginProvider 249; logoutProvider 259; setExtensionEnabled 272; startThread 326                                                                                                                                                                                                                                                                                                                                                                                   | P8, P9, P1, P6, P2+P4 ("Starting thread...") | 204.3 (1), 204.8 (4)            |
| `src/features/threads/hooks/use-thread-actions.ts`         | 1     | `mutate`, fanning out to renameSession, setSessionPinned, archiveSession, unarchiveSession, markSessionRead, setSidebarCollapsed                                                                                                                                                                                                                                                                                                                                                     | P1, P7                                       | this change                     |
| `src/features/threads/hooks/use-workspace-menu.tsx`        | 7     | renameWorkspace 133; removeWorkspace 154; hideWorkspaceIcon 165; detectWorkspaceIcon 176; createWorktree 192; removeWorktree 206; selectWorkspace 217                                                                                                                                                                                                                                                                                                                                | P1 (6), P8                                   | this change (6), 204.4 (1)      |
| `src/features/threads/sidebar.tsx`                         | 4     | setWorkspaceCollapsed 225; setThreadGrouping 544; pickWorkspace 556, 576                                                                                                                                                                                                                                                                                                                                                                                                             | P8, P1, P9 (2)                               | 204.5 (1), this change (3)      |

Every pattern maps to `runStateAction`/`runAction`, an outcome check and a key. No later migration needs a new helper feature, except that 204.3/204.4/204.5 will extend the hydration model for selection and view, which overlays here deliberately do not touch.

## Risks / Trade-offs

- [A patch that throws or is not pure breaks rendering on every new state] -> patches go through the two small helpers and are unit tested; a patch whose target is missing returns the state unchanged.
- [A failed optimistic action shows the old value next to a still-visible global `lastError` banner from main] -> accepted for now; the inline alert is the specific one. Merging the two is left to TASK-204.9's review of the umbrella criteria.
- [`withSessionError` raised by a session event inside a request's scope is attributed to that request] -> correct when the request caused it (for example a failed send); session events from the runtime run outside any request scope (spike 3).
- [`_invokeHandlers` is a private Electron field] -> already relied on by existing core specs; if Electron renames it, the helper throws "No IPC handler registered" and the suite fails loudly rather than passing silently.
- [Disabled rename item for a pending rename hides a second rename until main answers] -> deliberate, so a typed rename is never dropped by de-dup.
- [An orphan worktree whose project folder was deleted or moved on disk] -> the git lookup fails and the row shows the git error inline. This is unchanged from today in effect, and out of scope.

## Migration Plan

Additive. `updateSnapshot` stays for the 58 unmigrated sites; it only gains the `actionError` drop. `actionError` is optional, so old renderers ignore it. Rollback is reverting the change; no persisted data changes.
