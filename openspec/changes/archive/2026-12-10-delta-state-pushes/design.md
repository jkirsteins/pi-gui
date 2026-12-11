# Design

## Context

See proposal.md for why. The current code, as read for this change:

- Main projects the app state per window and sends it whole on every store emit: `WindowOwner.pushState`, `runImmediateStateAction` and `finishStateAction` in `apps/desktop/electron/windows/window-owner.ts`. Only the model catalog `runtimeByWorkspace` is left out when it is the same object as last time (`lastPublishedCatalog`). `stateForPush` empties `orchestrationChildren`.
- Token events are already coalesced to one store emit per 50 ms (`StreamingUiPublisher`). Discrete events (`sessionUpdated` with a new status, tool events, renames) emit at once, one push each.
- The store writes state immutably, but not with stable identity everywhere. `syncDerivedSessionState` rebuilds `extensionCommandCompatibilityByWorkspace` and the touched session's `sessionExtensionUiBySession` entry on every event. `refreshState` rebuilds every keyed record. `withRuntimeStatus` can rebuild every workspace object.
- The preload hands each push to the page through `contextBridge` (`onStateChanged` in `apps/desktop/electron/preload.ts`). The renderer reducer `reduceDesktopHydration` (`apps/desktop/src/app/desktop-app-state.ts`) replaces the live state with the push, guarded by revision.
- App holds the composer draft (`useComposerDraftSync`), so every key press re-renders App. `Sidebar` and `ConversationTimeline` are not memoized. Their props include callbacks and objects that App rebuilds on every render (`sidebarDrawer.thenDismiss(...)`, the `backlog` object, the `useThreadActions` result, the `expandedThreads` tuple). The sidebar passes its whole props through `ThreadListContext` to every row. `buildThreadSidebarModel` builds new entry objects on every call. `scheduledOrigins` in App depends on the whole `snapshot`.
- `App.tsx` has 1,429 lines. The lint limit is 1,440 (`eslint.config.mjs`).

## Spikes

All spikes ran outside the worktree in `/tmp/t275/` with the repository's Electron 37.10.3, React 19.2.4 and esbuild, on a calm machine.

1. **Where the per-push renderer time goes.** A synthetic state shaped like the user's (60 workspaces, 400 threads, 25 open sessions with 40 commands each, keyed records, 150 child links) is 586 KB of JSON. A sandboxed, context-isolated window got 60 pushes. The preload wrapped `ipcRenderer.emit` the way the lag probe does (`ipc:` span), the page timed its own handler and a `flushSync` React render of 400 rows.

   | Mode                        | `emit` span (copy + page handler) | page handler | React render | rows rendered per push                    | main `send` |
   | --------------------------- | --------------------------------- | ------------ | ------------ | ----------------------------------------- | ----------- |
   | full push, plain rows       | 5.67 ms                           | 0.00 ms      | 0.66 ms      | 407                                       | 1.25 ms     |
   | full push, `memo` rows      | 5.76 ms                           | 0.00 ms      | 0.72 ms      | 407                                       | 1.25 ms     |
   | change, merged, `memo` rows | 0.38 ms                           | 0.03 ms      | 0.30 ms      | 1 (plus 400 once for the first full push) | 0.14 ms     |

   Result: the probe's `ipc:pi-gui:state-changed` time is almost all the `contextBridge` copy of the payload. The reducer is negligible. Changes cut the copy about 15 times and the main-side send about 9 times. `memo` does nothing with full pushes, because every push brings new objects. With merged changes `memo` skips every unchanged row. The recorded 14 ms per push is this copy on a machine with load about 35.

2. **Change size and cost in main.** A prototype diff (identity first, `util.isDeepStrictEqual` for units whose identity changed) over 200 streaming ticks of the 586 KB state, with main's habit of rebuilding the extension UI and compatibility records simulated: average change 649 bytes (0.11% of the full state), 0.023 ms per diff. Worst cases: every workspace object rebuilt 0.10 ms; every object rebuilt (deep compare of everything) 2.2 ms. For comparison `structuredClone` of the full state takes 2.5 ms. `apply(diff(a, b))` deep-equalled `b` in all 200 ticks.

3. **IPC keeps `undefined` keys.** An object `{ gone: undefined, nested: { u: undefined } }` sent with `webContents.send` arrives with both keys present. So a change can set a key to `undefined`, and a rebuilt state can deep-equal main's state with explicit `undefined` values.

4. **Tests can observe and drop pushes in main.** Assigning `webContents.send` on the instance (what a test does through `electronApp.evaluate`) intercepts every send. Not calling the original drops a push. This is how the core tests log push times and sizes and make a gap. No product hook is needed for it.

5. **Crash and reload are reliable in a test.** In a sandboxed window, `webContents.forcefullyCrashRenderer()` then `webContents.reload()` gave `render-process-gone` (reason `killed`) and then `did-finish-load` in 5 of 5 tries, and `isCrashed()` was false afterwards. The same `webContents` object lives on, so a `send` wrapper set before the crash still logs the pushes after the reload. pi-gui does not reload a crashed window by itself; the View menu's Reload item (`main.ts`) calls the same `webContents.reload()`, and `tests/core/reopen-state.spec.ts` already crashes a renderer the same way.

6. **App.tsx line budget.** The plan below changes App by about -2 lines: the four-line `threadSidebarModel` `useMemo` becomes one `useThreadSidebarModel(snapshot)` call plus one import line, and the `scheduledOrigins` dependency list changes in place. All new code goes into new files or into `sidebar.tsx`, `conversation-timeline.tsx` and `desktop-app-state.ts`, which have no line limit.

## Goals / Non-Goals

Goals: the scenarios in `specs/state-pushes/spec.md` and `specs/render-scope/spec.md`.

Non-goals:

- A slice store with `useSyncExternalStore` selectors (a possible later backlog task).
- Fewer session events into main (TASK-276).
- Smaller action replies. They still carry the full projected state, model catalog included, as today.
- App's own render cost. App still re-renders on every push; only its subtrees skip. The lag workload reports will show what remains, including the untagged renderer time.
- Folding the separate extension UI channel (`pi-gui:extension-ui-changed`) into state pushes.

## Decisions

### 1. Push format and per-window sequence

`PiDesktopStatePush` in `apps/desktop/contracts/ipc.ts` becomes:

```ts
export type PiDesktopStatePush =
  | { readonly kind: "full"; readonly seq: number; readonly state: DesktopAppState }
  | {
      readonly kind: "delta";
      readonly seq: number;
      readonly baseSeq: number;
      readonly delta: DesktopStateDelta;
    };
```

`seq` counts the pushes to one window, starting at 1. A change names the push it applies to in `baseSeq`. The revision is not used for this, because the revision belongs to the store, not to one window's projection, and the extension UI channel also raises it. A full push always carries `runtimeByWorkspace`. The old "push without the catalog" shape goes away.

### 2. What a change holds, and where the code lives

`apps/desktop/contracts/desktop-state-delta.ts` (shared by main and renderer) defines the type and the apply function:

```ts
export const DESKTOP_STATE_RECORD_KEYS = [
  "worktreesByWorkspace",
  "runtimeByWorkspace",
  "sessionCommandsBySession",
  "sessionUsageBySession",
  "sessionExtensionUiBySession",
  "extensionCommandCompatibilityByWorkspace",
  "extensionFlagsByWorkspace",
  "extensionFlagsBySession",
  "lastViewedAtBySession",
  "lastInteractedAtBySession",
  "pinnedAtBySession",
] as const;
export type DesktopStateRecordKey = (typeof DESKTOP_STATE_RECORD_KEYS)[number];

export interface WorkspaceDelta {
  readonly id: string;
  /** The workspace's own fields; present when one changed or the workspace is new. */
  readonly header?: Omit<WorkspaceRecord, "sessions">;
  /** Thread ids in order; present when the order or the set of threads changed, or the workspace is new. */
  readonly sessionIds?: readonly string[];
  /** Threads that changed or were added. */
  readonly sessions?: readonly SessionRecord[];
}

export interface DesktopStateDelta {
  /** Top-level values replaced whole (not `workspaces`, not the record keys). */
  readonly set?: Partial<DesktopAppState>;
  /** Optional top-level keys that are gone. */
  readonly unset?: readonly (keyof DesktopAppState)[];
  readonly records?: Partial<
    Record<
      DesktopStateRecordKey,
      { readonly set: Readonly<Record<string, unknown>>; readonly remove: readonly string[] }
    >
  >;
  /** `ids` is present when the order or the set of workspaces changed. */
  readonly workspaces?: {
    readonly ids?: readonly string[];
    readonly changed: readonly WorkspaceDelta[];
  };
}

export function applyDesktopStateDelta(
  base: DesktopAppState,
  delta: DesktopStateDelta,
): DesktopAppState;
```

`applyDesktopStateDelta` copies `base` shallowly, assigns `set`, deletes `unset`, copies each named record and sets or removes its entries, and rebuilds `workspaces` from `ids` (or the base order). A workspace not in `changed` is the base object. A changed workspace is `{ ...(header ?? baseHeader), sessions }`, where `sessions` follows `sessionIds` (or the base order) and takes each thread from `sessions` or else from the base. Nothing else is copied, so every unnamed object keeps its identity.

`apps/desktop/electron/windows/state-delta.ts` (main only) holds `diffDesktopState(previous, next): DesktopStateDelta | undefined`. It returns `undefined` when nothing differs. Two units are equal when they are the same object, or else when `isDeepStrictEqual` from `node:util` says so. The deep check runs only on units whose identity changed (spike 2: at most 2.2 ms even when everything was rebuilt). It keeps changes small and renderer identity stable despite the store's rebuilt records.

Granularity is the thread record, chosen over smaller and larger units. A streaming tick changes three fields of one `SessionRecord` of about 600 bytes. Field-level changes would save a few hundred bytes and make apply and equality harder. Per-workspace changes would resend every thread of a workspace with hundreds of threads. The record keys get per-entry changes for the same reason: the user's model catalog file `catalogs.json` is about 650 KB, and in the spike state `sessionCommandsBySession` holds about 9 KB per open session.

### 3. Batching in main

`apps/desktop/electron/windows/state-push-scheduler.ts` holds one `StatePushScheduler` per window:

```ts
export const STATE_PUSH_INTERVAL_MS = 50;
export interface StatePushSchedulerOptions {
  readonly send: (push: PiDesktopStatePush) => void;
  readonly intervalMs?: number;
  readonly now?: () => number;
  readonly setTimer?: (callback: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}
export class StatePushScheduler {
  update(state: DesktopAppState): void; // newest projected state for this window
  foldExtensionUi(update: SessionExtensionUiUpdate): void;
  requestFull(afterSeq: number): void;
  reset(): void; // next push is full
  dispose(): void;
}
```

`update` keeps the state as pending. If the last send was `intervalMs` or more ago, it flushes at once (leading edge). Otherwise one timer flushes at `lastSentAt + intervalMs`. A flush sends a full push when nothing was sent yet, after `reset`, or after an accepted `requestFull`. Otherwise it sends `diffDesktopState(lastSent, pending)`, and nothing when the diff is `undefined`. Each send raises `seq` by one and remembers the sent state as `lastSent`.

`WindowOwner` keeps projecting at the same moments as today, because projection has side effects (`composerDraftSyncNonce` allocation, the `remote-persist` source) that must stay tied to the emit that caused them. Only the send is deferred: `pushState` and `runImmediateStateAction` call `scheduler.update(stateForPush(projected))` instead of `webContents.send`. The scheduler's `send` checks `canPublishToWindow` and calls `webContents.send(desktopIpc.stateChanged, push)` inside the existing `section("state.push", ...)`. `lastPublishedCatalog` is removed. `add` creates the scheduler; `remove` disposes it; the crash-recovery `did-finish-load` handler calls `reset()` before it publishes.

Why 50 ms: it equals the streaming publisher's interval, so streaming still shows at 20 updates per second. Main cannot see the window's frames, so "one per frame" is not available to it. A 16 ms interval would allow 60 pushes per second and would not tame bursts of discrete events. Applying a change takes under 1 ms (spike 1), so 50 ms leaves the window idle most of the time. The leading edge keeps a single change after a quiet moment instant, so a click still shows at once.

Action replies are not batched. They still return the projected state, and the renderer applies them under the revision guard as today. A push that waits behind an action reply carries an equal or newer revision, so it either confirms the reply or supersedes it.

### 4. What batching keeps

- **Draft sync source.** The window acts on a new `composerDraftSyncNonce` once, reading the source of the first push that carries it. In window B, a draft saved by window A first projects as `remote-persist`, and later emits with the same nonce project as `persist`. Sent one by one, B adopts the remote draft; coalesced, it would not when B has a local edit pending. So `update` keeps the pending push's `composerDraftSyncSource` when the new state has the same nonce as the pending push and that nonce differs from `lastSent`'s.
- **Extension UI updates.** They go to the window at once on their own channel, and the window raises its live revision to theirs. A push projected before such an update, but sent after it, would be dropped by the revision guard, and its other changes would wait for the next push, which might not come. So `WindowOwner`'s extension UI listener also calls `scheduler.foldExtensionUi(update)`. When a push is pending, that sets the update's entry in the pending state's `sessionExtensionUiBySession` and raises its revision to `update.revision` when higher. Without a pending push it does nothing: main's state already holds the update, so the next change carries it.

### 5. Gaps and full pushes

The renderer applies a change only to the push named by `baseSeq`. If its last applied push has another `seq` (or none: the window reloaded, or its first full push came before its listener existed), it ignores the change and calls `api.resendState(push.seq)`. The preload sends `desktopIpc.stateResend` (`"pi-gui:state-resend"`) with that number. `register-desktop-ipc.ts` validates a positive safe integer and calls `windows.resendState(event.sender, afterSeq)`, modeled on `resendSelectedTranscript`. `WindowOwner.resendState` calls `scheduler.requestFull(afterSeq)` and then `publishState(window)`, so a pending state always exists. `requestFull` ignores the request when the scheduler already sent a full push with a `seq` above `afterSeq`. That makes repeated requests from changes already in flight harmless and means a lost request is repeated by the next change. The full push goes through the normal interval.

After a renderer crash the resend path alone would also end in a correct state, but only after a change that the reloaded page must throw away. `reset()` in the `did-finish-load` handler makes the first push after the reload a full push, so the page needs no round trip. The scenario "a window whose renderer crashed gets a full push after it loads again" checks this: without `reset()` the first logged push after the reload is a change, and the scenario fails (spike 5 shows the crash and reload are reliable).

A change of the window's view (another thread selected) needs no full push. The change is the exact difference of two projections for the same window, so view fields are just more changed keys.

### 6. Renderer state

`DesktopHydrationModel` gets `pushBase: { readonly seq: number; readonly state: DesktopAppState } | null`. The event becomes `{ type: "state-pushed"; push: PiDesktopStatePush }`. The reducer:

- `full`: base = `push.state`.
- `delta`: when `pushBase?.seq === push.baseSeq`, base = `applyDesktopStateDelta(pushBase.state, push.delta)`; otherwise return the model unchanged.
- Then `pushBase = { seq: push.seq, state: base }`, and the live state becomes `mergeLiveSnapshot(live, base)` through `withLiveSnapshot`, exactly as a full push does today.

Keeping `pushBase` apart from the live state keeps today's meaning: what the reducer merges is the same full state main pushed, whatever action replies, local patches (`setSnapshot`) or extension UI updates did to the live state in between. The old "no catalog yet" special case is removed. The resend call lives in the `onStateChanged` listener in `useDesktopAppState`, which checks `modelRef.current.pushBase` before dispatching.

### 7. Test-only render counter

`apps/desktop/contracts/render-counts.ts` exports `RENDER_COUNTS_ARGUMENT = "--pi-gui-render-counts"`. `createWindow` in `apps/desktop/electron/main.ts` adds it to `additionalArguments` when `process.env.PI_APP_TEST_RENDER_COUNTS === "1"`. The preload exposes `renderCounts: true` on `piApp` only when the argument is present (`PiDesktopApi.renderCounts?: true`). `apps/desktop/src/lib/render-counts.ts` exports `useRenderCount(key: string)`. When `window.piApp?.renderCounts` is true it registers a `useLayoutEffect` with no dependency list that adds 1 to `window.__piRenderCounts[key]`, creating the object when missing and reading the global each time, so a test can reset it by assignment. A layout effect counts committed renders only; a component that `memo` skips runs no effect. The flag is fixed for the window's life, so the conditional hook keeps a fixed order, as `useRenderSection` does.

Keys: `sidebar` in the sidebar body, `timeline` in the timeline body, `composer` in `ComposerPanel`, `row:<workspaceId>:<sessionId>` in `ThreadSessionRow` (not for the drag overlay copy).

### 8. Memo boundaries

`apps/desktop/src/lib/stable-props.ts` exports `useStableProps<T extends object>(value: T): T`. It returns an object with the same keys. Each field that holds a function is a forwarder that is created once per key and calls the latest function, read from a ref that is assigned during render. Every other field, `undefined` included, is passed through as it is. The returned object changes identity only when a non-function field changes (`Object.is`), when a field switches between a function and a non-function, or when the key set changes. So an optional callback that becomes `undefined` (for example `onForkFromMessage` while the thread runs) still reaches the body as `undefined`, and its forwarder comes back when the callback does. With it, a thin wrapper can take App's unstable props and hand a `memo` body props that change only when data changes, without growing App.

- **Sidebar.** `Sidebar` (the export App uses) becomes a thin wrapper. It applies `useStableProps` to `wsMenu`, `threadMenu` and `backlog`, then to the whole props object with those three replaced, splits `expandedThreads` into `expanded` and `setExpanded`, and renders `SidebarBody = memo(...)`, which holds today's body. `useRenderSection("render:sidebar")` and `useRenderCount("sidebar")` move into `SidebarBody`.
- **Rows.** `ThreadSessionRow` becomes `memo(forwardRef(...))`. Its callbacks become stable handlers that take the target: `onSelectSession(target)`, `onSetSessionPinned(target, pinned)` and `onAction(target)`, where the parent passes `onArchiveSession` or `onUnarchiveSession`. Parents pass `active` as a boolean, not the selected workspace and session objects. `ThreadListContext` no longer carries `props`. Its value is built with `useMemo` from what rows read: `shortcuts`, `expanded`, a `useCallback` `toggle`, `runViewActive` (`activeView === "run"`), `backlogWorkspaceIds`, `openBacklogTask`, `selectedKey` (`workspaceId:sessionId`), `threadMenu`, `onSelectSession`, `onSetSessionPinned`, `onArchiveSession`. Child rows read their handlers from it.
- **Stable entries.** `buildThreadSidebarModel(state, nowMs, previous?)` in `thread-groups.ts` reuses the previous `ThreadListEntry` for a key when `folderId`, `workspaceId`, `session` (same object), `environment` fields, `contextLabel`, `parentKey`, `awaitingAnswer`, `isWorkflow` and the `children` (same length, each the same object after reuse) all match. Reuse happens inside `nestThreads`' `build`, which builds children first. New hook `useThreadSidebarModel(snapshot)` in `apps/desktop/src/features/threads/use-thread-sidebar-model.ts` keeps the previous model in a ref and rebuilds on `[snapshot]`, as App does today, so recency buckets still refresh on every push.
- **Thread menu.** `useThreadActions` returns its object through `useMemo`, keyed on `platform`, `openMenu`, `renameSessionId` and `renameDraft`. Its functions read changing inputs through refs. Rows get it unchanged while no menu or rename state changes.
- **Timeline.** `ConversationTimeline` becomes a thin wrapper that applies `useStableProps` to `viewport` and `threadSearch`, then to the props, and renders `ConversationTimelineBody = memo(...)`. `useRenderSection("render:timeline")` and `useRenderCount("timeline")` move into the body. In App, `scheduledOrigins` depends on `[pins.timeline, selectedSession?.id, selectedWorkspace?.id, snapshot?.scheduledTasks]` instead of the whole `snapshot` and `selectedSession` objects.
- **Composer.** `ComposerPanel` gets `useRenderCount("composer")` only.

When a render-scope scenario fails, find the prop whose identity changed (compare each prop with `Object.is` in the wrapper while debugging) and make it stable where it is made, for example with `useMemo` in the hook that returns it.

Ancestor rows re-render too. A changed child gives its parent a new entry (the `children` check in entry reuse), so every row it is nested under re-renders. This is required: the parent's status mark rolls up from its children (spec `sidebar-child-activity`). Review finding 4 of PR #78 called it a defect and was refuted for this reason. The render-scope requirement now names these rows, to match the roll-up spec.

### 8a. Hooks that depend on a function prop (audit)

A forwarder never changes identity. A hook that lists a wrapped function in its dependencies would stop re-running when that function changes, and a ref callback would not be called again. All hooks and ref callbacks under the two wrappers were read for this design. Function props that pass through `useStableProps` reach these places:

| Where                                                 | Hook or ref                                                                                                                                                    | Depends on                                                                                                                                                | Effect of the forwarder                                                                                                                                                                                                                                                        |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sidebar.tsx`, `Sidebar` body                         | `useEffect` clearing `threadShortcutOrderRef`                                                                                                                  | `[threadShortcutOrderRef]` (a ref object, passed through)                                                                                                 | none                                                                                                                                                                                                                                                                           |
| `sidebar.tsx`, `Sidebar` body                         | rename-reveal `useEffect`                                                                                                                                      | `[renameSessionId]` (data); calls `setFolderCollapsed`, a local closure over `api`, `setSnapshot` and `updateSnapshot`                                    | none: it reads the latest functions when it runs, and it runs once per rename on purpose                                                                                                                                                                                       |
| `sidebar.tsx`, `Sidebar` body                         | ancestor-reveal `useEffect`                                                                                                                                    | `[selectedWorkspace?.id, selectedSession?.id, renameSessionId, threadSidebarModel.recencyOrder]` (data); calls `setExpandedThreads`, a React state setter | none                                                                                                                                                                                                                                                                           |
| `sidebar.tsx`, `ThreadGroupingControl`                | four effects                                                                                                                                                   | `[open]`, `[]`, `[open]`, `[submenuOpen]` (local state)                                                                                                   | none; `onChange` is only an event handler                                                                                                                                                                                                                                      |
| `run-menu.tsx`, `RunMenuButton` and its menu          | effects                                                                                                                                                        | `[api, workspace.id]` and `[anchorRef, onClose]` (`api` is an object, passed through; `onClose` is local)                                                 | none                                                                                                                                                                                                                                                                           |
| `pane-resize-handle.tsx`                              | `useEffect`                                                                                                                                                    | `[]`                                                                                                                                                      | none                                                                                                                                                                                                                                                                           |
| `sidebar.tsx`, rows and folders                       | `ref={threadMenu.menuWrapRef}`, `threadMenu.renamePanelRef`, `wsMenu.workspaceMenuWrapRef`, `wsMenu.workspaceRenamePanelRef`, `wsMenu.workspaceRenameInputRef` | `RefObject`s made by `useRef`, not functions                                                                                                              | passed through unchanged                                                                                                                                                                                                                                                       |
| `conversation-timeline.tsx`                           | `ref={viewport.attachPane}`                                                                                                                                    | ref callback, `useCallback([paneRef])` in `use-timeline-viewport.ts`, already stable for the life of the hook                                             | none: React never saw it change before either                                                                                                                                                                                                                                  |
| `conversation-timeline.tsx`, `MeasuredTimelineItem`   | measuring `useLayoutEffect`                                                                                                                                    | `[item, onHeightChange, generation]`; `onHeightChange` is `viewport.measureRow`, `useCallback([schedule])`, already stable                                | none                                                                                                                                                                                                                                                                           |
| `conversation-timeline.tsx`                           | `toggleToolCall`, `markersByMessage`, tool-id cleanup                                                                                                          | local state, `annotations.list`, `transcript` (data)                                                                                                      | none                                                                                                                                                                                                                                                                           |
| `annotation-selection.tsx` (`useAnnotationSelection`) | effects                                                                                                                                                        | `[annotations, paneRef, snapEditorToMarker]`, `[addSelection, platform, selection]`, local values                                                         | none: `annotations` is a `useMemo` object (`use-transcript-annotations.ts`) and is passed through, not wrapped                                                                                                                                                                 |
| `thread-search.tsx`, `ThreadSearchBar`                | no hooks with dependencies                                                                                                                                     | -                                                                                                                                                         | none                                                                                                                                                                                                                                                                           |
| `message-markdown.tsx`, `MessageMarkdown`             | two `useMemo`s                                                                                                                                                 | `[onOpenWorkspaceFileLine]` and `[onOpenWorkspaceFileLine, workspacePath]`                                                                                | they rebuild only when the callback is added or removed, not when App makes a new one. The built components call the forwarder, so they still reach App's latest handler. This is the intended gain, and the function-or-`undefined` rule above keeps the add and remove cases |

No hook needs a change. The search covered `src/features/conversation`, `src/features/extensions` and `src/features/mcp` for dependency lists naming any timeline callback prop, and every hook in `sidebar.tsx` and the files it imports. A new hook that lists a wrapped function prop must instead list the data that should make it re-run.

### 9. Row time labels

`apps/desktop/src/lib/relative-time.ts` exports a component `RelativeTime({ value })`. It renders `formatRelativeTime(value)` through `useSyncExternalStore`, subscribed to one shared clock: a single `setInterval` of 30 seconds that runs while at least one label is mounted. The snapshot is the formatted string, so React re-renders a label only when its text changes, and never re-renders the row. `ThreadSessionRow` renders `<RelativeTime value={sessionLastInteractedAt(thread.session)} />` inside `.session-row__time`.

### 10. Tests that read push payloads

`selectSessionViaIpcAndCaptureStateEvents` in `apps/desktop/tests/core/multi-window.spec.ts` and the push recorder in `apps/desktop/tests/core/orchestration-runtime-tools.spec.ts` read each push as a full state. They change to the new shape: from a `full` push read `push.state`, from a change read `push.delta.set` (selection ids, `childThreadLinks`) and `push.delta.workspaces` (thread titles), and record nothing when the value is absent. `apps/desktop/tests/unit/desktop-app-state.spec.ts` tests that dispatch `state-pushed` wrap their states as `{ kind: "full", seq, state }`; the test "a state push without the model catalog keeps the catalog the window has" is removed, because that push shape no longer exists and the catalog case is covered by "a change for one thread is small and leaves the model catalog out".

## Risks / Trade-offs

- [A bug in diff or apply shows the window a wrong state until the next full push] -> The round-trip scenario covers every kind of change. A missed or reordered push is caught by `baseSeq`. Reloading the window always ends in a full push.
- [Function props become forwarders, so a hook that lists a function prop as a dependency no longer re-runs when the function changes] -> Decision 8a lists every such hook under the two wrappers. None needs to re-run on a new function, so none changes.
- [A function called during render, such as `threadMenu.actionsFor(thread)`, may give an older answer until the row re-renders] -> The menu renders only while open, and opening it changes `openMenu`, which re-renders the row with the latest forwarder.
- [Up to 50 ms more delay for the second and later changes in a burst] -> Equal to the existing streaming interval. Action replies are not delayed.
- [Tests that count pushes right after setup may see one late batched push] -> `extension-ui-updates.spec.ts` expects zero state pushes during its burst. If a push from its setup lands after its counter starts, the test waits until no push came for 150 ms before it starts counting.
- [The deep-equal fallback costs main time when much is rebuilt] -> At most 2.2 ms for a 586 KB state, and only on flushes after a rebuild such as `refreshState`, at most one per 50 ms per window.

## Migration Plan

No stored data changes. Main and renderer ship together, so the push format changes in one step. Rollback is a revert.
