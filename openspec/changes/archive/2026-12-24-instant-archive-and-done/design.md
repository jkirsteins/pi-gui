## Context

Archive from the UI runs `runStateAction` in `apps/desktop/src/features/threads/hooks/use-thread-actions.ts` with the key `threadArchiveKey` and no optimistic patch. The row changes only when main answers. Main's `archiveSession` (`apps/desktop/electron/workspace/app-store-workspace.ts`) finds the family (`descendantThreads` and `workflowTreeOf` from `apps/desktop/electron/workspace/archive-family.ts`), then for each thread stops a busy run, cancels dialogs, archives the session, retires the worktree and deletes scheduled tasks, and then picks the selection (`selectionAfterArchiving` for one thread, `selectionAfterArchivingFamily` for a family, and the New thread screen stays when it was shown). Restore works the same way, without a patch.

"Done and archive" (Done card) and "Merge and archive" (merge card) set `archiveAfterRun` in `plugins/lifecycle/extensions/lifecycle.ts`. On an unstopped `agent_settled` the plugin emits `pi-gui:archive-task`. The orchestration extension (`apps/desktop/electron/orchestration/orchestration-runtime.ts`) passes it to main (`archiveTask` in `apps/desktop/electron/main.ts`), which calls `store.noteTaskArchiveRequested` and then `store.archiveSession` inside a window action. Until then the thread stays listed with a spinner.

## Goals / Non-Goals

**Goals:**

- UI archive: the thread and its family leave every list, and the selection moves, before main answers. No "Archiving..." shows. A failure brings the thread back with the error under its row.
- UI restore: the thread is listed outside Archived before main answers. No "Restoring..." shows.
- Done and archive, Merge and archive: the lead and its family leave every list, and the window showing the lead moves on, as soon as the user picks the option. The archive still runs after the run. A run that ends without the archive request, or a failed archive, lists the threads again.

**Non-Goals:**

- Making main's archive steps faster, or running them outside main's action queue.
- Archives an agent starts (`archive_child_threads`, archive-if-idle).
- Hiding the thread at once in other windows and on the phone for the UI path (they follow main's answer).
- A restore of a thread that waits for its run to end.

## Decisions

### 1. One mark: `SessionRecord.archivePending`

- `SessionRecord` in `apps/desktop/contracts/desktop-state.ts` gets `readonly archivePending?: true`, with the doc line "Set while the thread is being archived or waits for its run to end before it is archived. Thread lists leave it out."
- Two sources set it. The window's optimistic patch sets it for the UI path (Decision 3). Main's projection sets it for the Done path (Decision 5).
- `buildThreadSidebarModel` in `apps/desktop/contracts/thread-groups.ts` drops entries whose session has `archivePending` in the same `.filter` that drops thread starts, before `nestThreads`. So the pinned, history, archived and recency lists leave it out. The thread shortcuts and Cmd-K read `recencyOrder`, and the phone projection uses the same model, so they leave it out too.
- Why not fake `archivedAt`: the thread would show under Archived with a Restore button while it is still running or still being archived.

### 2. One copy of the family and selection rules

- Move `apps/desktop/electron/workspace/archive-family.ts` to `apps/desktop/contracts/archive-family.ts` (`git mv`). It has no Node or Electron imports. Its only outside import is the type `RefreshStateOptions`; replace it with this type in the same file:

  ```ts
  export interface ArchiveSelection {
    readonly selectedWorkspaceId: string;
    readonly selectedSessionId: string;
    readonly activeView: AppView;
  }
  ```

  `selectionAfterArchivingFamily` returns `ArchiveSelection` and drops `clearLastError`. Its state argument keeps optional fields; use `?? ""` for a missing selected id.
- Move `selectionAfterArchiving` from `app-store-workspace.ts` into the same file, unchanged except: it returns `ArchiveSelection` (no `clearLastError`), and its candidates also skip sessions with `archivePending`. Spike 1 shows why: today main can pick a thread that is about to be archived.
- Add two functions to the file:

  ```ts
  /** The open threads archived with `target`: its descendants, then a workflow's leads and their workers. */
  export function archiveFamilyOf(state: ArchiveFamilyState, target: WorkspaceSessionTarget): WorkspaceSessionTarget[];
  /** Where the window goes when `target` and `family` are archived. */
  export function selectionAfterArchive(state: ArchiveFamilyState, target: WorkspaceSessionTarget, family: readonly WorkspaceSessionTarget[]): ArchiveSelection;
  ```

  `ArchiveFamilyState` is the existing `WorkspaceStateView` shape (move that interface here and export it; `app-store-workspace.ts` imports it). `archiveFamilyOf` is today's code from `archiveSession`: `[...descendantThreads(links, target), ...workflowTreeOf(state, target)]` filtered to threads that exist and have no `archivedAt`. `selectionAfterArchive` is today's code too: the family rule when `family` is not empty (root workspace = the target workspace's `rootWorkspaceId`, else its id), else the single-thread rule; then, when `state.activeView` is "new-thread", the result's `activeView` is "new-thread".
- Main's `archiveSession` uses both. It computes `children = archiveFamilyOf(before, target)` and, after archiving, `selection = selectionAfterArchive({ ...store.workspaceState(), activeView: before.activeView }, target, children)`, then `refreshState({ ...selection, clearLastError: true })`. Do not call `.reverse()` on `children` in place; pass `[...children].reverse()` to `archiveThreads`.
- Update the importers: `app-store-workspace.ts`, `apps/desktop/electron/application/app-store.ts`, the comment in `apps/desktop/electron/orchestration/app-store-orchestration.ts`, `apps/desktop/tests/unit/archive-family.spec.ts` and `apps/desktop/tests/unit/archive-child-threads.spec.ts`.

### 3. UI archive: an optimistic patch computed at the click

- New `archiveSessionPatch(state: DesktopAppState, target: WorkspaceSessionTarget): StatePatch` in `apps/desktop/src/app/actions/state-patches.ts`.
- It computes once, from the state at the click: `family = archiveFamilyOf(state, target)`, `next = selectionAfterArchive(state, target, family)`, and `before = { selectedWorkspaceId, selectedSessionId, activeView }` of `state`.
- The returned patch, on any live state:
  1. sets `archivePending: true` on the target and every family thread that exists in the live state (use `patchSession`);
  2. when the live state's selected workspace, selected session and active view all equal `before`, and `next` differs from `before`, applies `next`. When `next.selectedSessionId` differs from the live selected session, it applies `clearedThreadFields` first, like `selectThreadPatch`.
- Why compute at the click: main pushes states while it archives. A push can show the children archived and the target not yet. Recomputing then would give an empty family and the single-thread rule, so the selection would jump.
- `useThreadActions` gets a new parameter `snapshot: DesktopAppState | null`. `App.tsx` passes `snapshot`. `archive` adds `optimistic: snapshot ? archiveSessionPatch(snapshot, target) : undefined`. The key and label stay. The action stays pending until main answers: the row is hidden, so no indicator is seen, and the "runs once" guard stays.
- A failure drops the patch (the existing optimistic settle), so the thread and the selection come back, and the failed status shows under the row as today.

### 4. UI restore: an optimistic patch and an early release

- New `restoreSessionPatch(target: WorkspaceSessionTarget): StatePatch` in `state-patches.ts`. It mirrors main's `unarchiveSession`: it removes `archivedAt` from the target (`patchSession`); when the live selected workspace is the target's and no thread is selected, it selects the target and applies `clearedThreadFields`; it sets `activeView` to "threads". It returns the state unchanged when the target is missing.
- `restore` adds `optimistic: restoreSessionPatch(target)` and its `run` becomes `(release) => { release(); return desktopApi.unarchiveSession(target); }`. The restored row is visible, so without `release` its "Restoring..." indicator would show after 150 ms. The tracker still records a late failure after `release` (existing behaviour, `action-tracker.spec.ts`).

### 5. Main: a pending mark for the Done path

In `DesktopAppStore` (`apps/desktop/electron/application/app-store.ts`), next to `archivingThreads`:

- `private readonly archivePending = new Map<string, { threads: ReadonlySet<string>; sawRunning: boolean; requested: boolean }>()`, keyed by the lead's `sessionKey`.
- `async markTaskArchivePending(sessionRef: SessionRef): Promise<DesktopAppState>`: `await this.initialize()`; `state = this.workspaceState()`; `family = [...descendantThreads(state.childThreadLinks ?? [], sessionRef), ...workflowTreeOf(state, sessionRef)]`, with archived threads kept (not `archiveFamilyOf`, see "The stand-down on Done" below); set the entry to `{ threads: new Set([sessionRef, ...family].map(sessionKey)), sawRunning: previous?.sawRunning === true || this.sessionFromState(sessionRef)?.status === "running", requested: false }`; return `this.refreshState({ ...selectionAfterArchive(state, sessionRef, family), clearLastError: true })`.
- `private withArchivePending(input: DesktopAppState): DesktopAppState`: the same shape as `withTurnWait`. It sets `archivePending: true` on every session in any entry's `threads` and removes the field from every other session, keeping unchanged records' identity. Add it to the publish chain: `this.withThreadPause(this.withTurnWait(this.withArchivePending(this.withPhoneAccess(...))))`. Keep a `projectedArchivePending` boolean like `projectedTurnWait`, so an empty map after a non-empty one still clears the fields once.
- `noteTaskArchiveRequested(sessionRef)` also sets `requested = true` on the entry keyed by `sessionRef`.
- New `private noteArchivePendingStatus(sessionRef: SessionRef, status: string): void`, called right after each of the two `noteQuickAnswerStatus` calls in the session event handler. For the entry keyed by `sessionRef`: when `status === "running"`, set `sawRunning = true`; otherwise, when `sawRunning && !requested`, delete the entry. The handler's publish then projects the change.
- New host method `clearArchivePending(target: WorkspaceSessionTarget): void` on `WorkspaceOwnerHost`, wired in the store's workspace host object next to `beginArchiving`: it deletes the entry keyed by `target`. In `archiveSession`, wrap the `archiveThreads` call in `try { ... } finally { store.clearArchivePending(target); }`, so both the answer and the error state have no stale mark.
- **The stand-down on Done.** When `set_stage` applies Done, the plugin emits `pi-gui:task-done` right after the pending event. Main's `standDownTask` (`app-store.ts`) then stops and archives every descendant of the lead (`archiveDescendants`) while the lead still runs. This change keeps that. So:
  - A task's workers are archived during `set_stage`, not at the run's end. Only the lead waits for the run. A stopped run lists the lead again; its workers stay archived.
  - The two calls race in main. If the stand-down archives the workers before `markTaskArchivePending` reads the state, an open-only family would be empty, the single-thread rule would apply, and the window could jump to another thread. Keeping archived threads in the family makes the family rule (New thread screen) apply either way.
  - The mark on a worker has no visible effect: a worker is a task member, which has no sidebar row, and the stand-down archives it at once. The mark still matters for a workflow thread's subtask leads, which have rows and which the stand-down does not archive (it walks only `childThreadLinks`). So the mark keeps covering the whole family. A mark on an already archived thread hides it from the Archived group until the mark goes.
- **Moving off the lead (review fix round 1).** Main records the mark when the event arrives, before any await, and only the selection move waits in the window queue. Main's catalog fallback (`resolveSelectedSessionIdFromCatalog` in `workspace/startup-selection.ts`, used by every refresh) skips threads marked `archivePending`, as it skips archived ones (review fix round 2). So no later plain refresh, such as the stand-down's, can pick the hidden lead again. The window view's last fallback (`resolveViewSessionId` in `app-store.ts`) skips threads marked `archivePending`, as it skips archived ones. Without these skips, main falls back to the first unarchived thread, which is the lead itself. For a lead with no workers and no other open thread in its project, the result is the threads view with no thread selected. This is the same result as today's archive of a lone thread.
- Why the run end, not a plugin "cancel" event: main already relies on the archive request arriving before main applies the run's end (`noteTaskArchiveRequested`; spike 2). So a run that ends with no request noted will get no archive. This also covers a plugin that fails before it emits.

### 6. The pending event and its bridge

- `apps/desktop/electron/orchestration/orchestration-runtime.ts`: export `archiveTaskPendingEvent = "pi-gui:archive-task-pending"`. Add `readonly archiveTaskPending: (ctx: ExtensionContext) => Promise<void>` to `OrchestrationRuntimeBridge`. Add a listener like the `archiveTaskEvent` one: `ownContext(data)`, then `bridge.archiveTaskPending(ctx).catch(...)` with the log line "[orchestration] archive pending request failed:".
- `apps/desktop/electron/runtime/runtime-bridges.ts`: `archiveTaskPending: call("archiveTaskPending")` and `"orchestration.archiveTaskPending": run(bridge.archiveTaskPending)`.
- `apps/desktop/electron/main.ts`, in `createStoreBackedOrchestrationRuntimeBridge`:

  ```ts
  archiveTaskPending: async (ctx) => {
    const sessionRef = sessionRefFromExtensionContext(ctx);
    await store.initialize();
    // Run inside a window's action so that window moves off the thread now.
    const window = windowOwner.windowShowingSession(sessionRef) ?? windowOwner.active();
    await withActionErrorScope(() =>
      windowOwner.runStateAction(window, () => store.markTaskArchivePending(sessionRef)),
    );
  },
  ```

### 7. The plugin emits the event when the user picks

In `plugins/lifecycle/extensions/lifecycle.ts`:

- Add `const ARCHIVE_PENDING_EVENT = "pi-gui:archive-task-pending";` next to `DONE_ARCHIVE_OPTION`.
- In `offerMerge`'s `.then`, when `choice === "Merge and archive"`, emit `pi.events.emit(ARCHIVE_PENDING_EVENT, { sessionId: ctx.sessionManager.getSessionId() })` first, before `writeState` and `pi.sendMessage`.
- In `set_stage`, change `if (archiveOnSettle) archiveAfterRun = true;` so it also emits the event with `ctx.sessionManager.getSessionId()`. This covers "Done and archive" and Done applied from a "Merge and archive" approval. It runs only after the state is written, so a refused or stale `set_stage` emits nothing.

### 8. Tests that change with the contract

- `apps/desktop/tests/core/responsive-actions.spec.ts`: "a slowed archive shows progress on the thread row" becomes "an archived thread leaves the sidebar at once". "archiving twice while pending calls main once" is deleted: the row is gone after the first click, and the shortcut then acts on the next thread. "restore and mark as read show progress on the thread row" splits into "a restored thread is listed at once" and "mark as read shows progress on the thread row". "a pending action does not hide the error of another action on the same thread" (in no spec) holds a rename instead of an archive, because an archived row is hidden.
- `apps/desktop/tests/core/visible-action-progress.spec.ts`: "a slowed archive shows its progress text on the thread row" is deleted. "two pending actions on a thread row..." holds pin and rename.
- The removed scenarios: their requirements keep other checks of the same rule (unit tests for the delay and the "runs once" guard, the project menu, the folder row and the header).

## Spikes and assumptions

All spikes ran in a throwaway copy of this commit (`git archive HEAD` into `/tmp/spike-instant-archive`, with the primary checkout's `node_modules` linked read-only).

1. **Main's selection rule on the four unit fixtures.** A throwaway unit test ran today's `selectionAfterArchiving`, `selectionAfterArchivingFamily` and the new-thread rule from `archiveSession`. Results: (a) picks D, the thread that waits to be archived; (b) New thread screen with no thread; (c) B with the New thread screen kept; (d) A with view "threads". So (b), (c) and (d) match today's main, and (a) needs the new `archivePending` skip.
2. **The archive request arrives before main applies the run's end.** Ran the existing core tests "merge and archive from the sidebar shows progress until the row leaves the list" and "a failed archive after merge and archive shows the failure in the row": both passed (33.7 s, 35.8 s). The first one only passes when `noteTaskArchiveRequested` runs before the run's end. Fork CI does not run core tests, so this run is the proof.
3. **A stopped run reports `aborted`.** `agent-session.js` in `@earendil-works/pi-coding-agent` (`_emitAgentSettled`, near line 755) sends `agent_settled` with `aborted = this._agentRunAbortRequested` to extensions first, then to the host. The plugin skips `pi-gui:archive-task` on `aborted`, so main sees the run end with no request.
4. **Tracker release and optimistic overlays.** The existing unit tests `action-tracker.spec.ts`, `desktop-app-state.spec.ts`, `archive-family.spec.ts` and `state-patches.spec.ts` pass at this commit (29 passed). They show that `release` ends the pending state and still records a late failure, and that overlays re-run over newer states and drop on settle.
5. **The window has the data for the family.** Pushed state carries `childThreadLinks` and `workflows` with each node's `lead` (`desktop-state.ts`, `workflows.ts`).
6. **Card answers do not wait in main's action queue.** `answerQuestionCard` uses `immediate` in `register-desktop-ipc.ts`. The pending mark runs as a queued window action, which waits only for other window actions.
7. **The core rigs can hold the lead's last reply.** `startStopWorkRig`'s `reply` may return a promise (`stop-work-rig.ts`), and the sidebar quick-answer rig holds its replies with release files.
8. **Workers are archived at Done, before the run ends.** Found by the implementer and checked in code: `set_stage` emits `pi-gui:task-done` (`lifecycle.ts`, after the state write), and `standDownTask` calls `workspaceOwner.archiveDescendants(leadRef)` (`app-store.ts`). The scenarios therefore check only that the lead is not archived while its run goes on.

## Risks / Trade-offs

- Main's window actions run one at a time. After an instant archive the sidebar and the selection change at once, but the next thread's transcript arrives only when main finishes the archive. Making the archive faster is out of scope.
- For the UI path, other windows and the phone change only when main answers. For the Done path they change at once (main's mark).
- A lead hidden by "Merge and archive" whose merge run never starts stays hidden until one of its runs ends or the app restarts.
- The pending mark lives in memory. A restart drops it. The plugin's `archiveAfterRun` lives in memory too, so both forget the archive together.
- Only the window that shows the lead (or else the active window) moves. Another window that shows a worker of the task keeps showing it.
- When the background archive of the Done path runs, main's rule sets the active view to "threads" if the user opened another view such as Settings meanwhile. This is today's behaviour of the archive; it is now more likely because the user has moved on.
- `useOpenableThreads` (opening a thread by id, for example from a link) does not check `archivePending`, so it can still open a hidden thread.

## Size

The delta specs hold 22 scenarios. 12 of them are new or changed. The other 10 are unchanged scenarios that a MODIFIED or replacement requirement has to carry in full. Three accepted scenarios are dropped with no replacement ("A slowed archive shows progress on the thread row", "Archiving twice while pending calls main once", "A slowed archive shows its progress text on the thread row").

OpenSpec does not let a MODIFIED requirement drop or rename a scenario. So four `action-feedback` requirements and one `sidebar-quick-answers` requirement are REMOVED and ADDED again under a slightly different name, with their other scenarios unchanged. The plugin's new event is its own small ADDED requirement in `task-stages`, so the accepted Done card and merge requirements stay as they are.

Recommendation: keep one change. The UI path and the Done path share the moved rules (Decision 2) and the `archivePending` mark (Decision 1); splitting them would make the second slice rework the same files.

Possible split, if the user prefers smaller pull requests. Each slice ships something usable alone:

- Slice 1, "Instant archive and restore from the UI": Decisions 1 to 4 and 8, the `action-feedback` delta.
- Slice 2, "Instant Done and archive": Decisions 5 to 7, the `task-archive`, `sidebar-quick-answers` and `task-stages` deltas. It waits on slice 1.

## Review bar

The scenario checks prove:

- UI archive in the real app: the row is gone and the next thread is active while main's handler is held; no "Archiving" status after 400 ms; the thread is archived after the release.
- A failed UI archive: the row is listed again with the error under it (the existing scenario "A forced archive failure shows the error under the thread row", unchanged).
- UI restore in the real app: the row is outside Archived while main's handler is held; no "Restoring" status after 400 ms; the thread has no `archivedAt` after the release.
- A failed UI restore: the row is back in the Archived group with the error under it, and the thread is still archived.
- The window's archive patch: the family is marked, the selection follows main's rules for one thread, a family and the New thread screen, a thread that is not selected leaves the selection alone, and threads that are archived or wait to be archived are skipped.
- Done and archive in the real app: while the lead still runs, its row is gone, main marks the lead and does not archive it, and the New thread screen shows; after the run the lead and the worker are archived and unmarked.
- A stopped run: the marks go, the lead is not archived and its row is back.
- Merge and archive from the sidebar: the row is gone from the click through the run and the held archive; after the archive the lead is archived and unmarked. A failed archive lists the row again with the error.
- The plugin emits `pi-gui:archive-task-pending` at the right moments and not for "keep open" options.
- The app accepts both events only for the thread that sent them.

The checks leave out (accepted risks):

- The header menu, the archive shortcut and the command palette paths of the UI archive; they call the same `archive` function as the row button.
- Other windows and the phone. The phone uses the shared sidebar model, but no check runs the phone projection.
- The transcript area while main is still archiving, and any rendering or animation.
- Timing: no check measures how fast the row goes.
- `useOpenableThreads`, multi-window selection, a merge run that never starts, and app restart while a mark is set.
