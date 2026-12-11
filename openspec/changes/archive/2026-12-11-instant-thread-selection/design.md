# Design

## Context

See proposal.md for why. The design rests on these facts. I read them from the code on 2026-12-11, and spikes 1 to 3 below test the ones that are not plain code reads.

- A thread click calls `handleSelectSession` in `App.tsx` (:822). It flushes the pending draft write (`flushComposerDraft`), saves the scroll position, focuses the composer when the thread is already open, and then calls `updateSnapshot(setSnapshot, () => api.selectSession(target))`. Nothing on screen changes before main answers. The sidebar (`onSelectSession`), the command palette (`onOpenThread`), the workflow board (`WorkflowPane onOpen`) and the thread shortcuts (`selectThreadRef`) all call `handleSelectSession`. `api.selectSession` has no other caller in `src`.
- A project click calls `useWorkspaceMenu().selectWorkspace` (`use-workspace-menu.tsx` :227), which calls `updateSnapshot(... api.selectWorkspace(id))`. The sidebar folder row calls it only for a folder with no threads (`sidebar.tsx` :1136; a folder with threads folds instead). The command palette calls it through `onOpenWorkspace` (`App.tsx` :943).
- Main handles both requests with `run(...)` in `register-desktop-ipc.ts` (:400 and :467), so they go through the window's one serialized action queue, in arrival order, with view switches and draft writes (`updateComposerDraft`, :1078, also uses `run`).
- `selectSessionFast` (`app-store.ts` :1452) first calls `applyFastSessionSelection` (:5786). That sets the selection, `activeView: "threads"`, the new thread's `composerDraft` and `composerAttachments`, `composerDraftSyncSource: "selection"`, a new `composerDraftSyncNonce` and `lastError: undefined`, and pushes the state at once. Then it loads the thread (`hydrateSelectedSessionAfterSelection`, which waits for the thread's pi) and publishes its transcript. The answer comes last. `selectWorkspace` (`app-store-workspace.ts` :296) keeps the thread when the project is already selected. Otherwise it asks for no thread, and `refreshState` picks the first thread of the project that is not archived (`resolveSelectedSessionIdFromCatalog`), or none.
- The state holds only the open thread's draft (`composerDraft`), attachments, queued messages, `editingQueuedMessageId` and `lastError`. Main projects them for each window (`projectStateForView`, :1112), and a selection change always gets a new sync nonce and the source `"selection"`.
- `useComposerDraftSync` keys the composer by the shown thread. When the shown thread changes, it loads `snapshot.composerDraft` at once and remembers the nonce. Later it adopts a new draft from main when the nonce changes, unless a local edit is pending and the source is `persist`, `state` or `command` (`shouldAdoptComposerSnapshot`). `"selection"` is always adopted. So if the shown thread changed before main's state did, the composer would load the old thread's draft under the new thread. That is the leak this change must prevent.
- The renderer shows `overlaidSnapshot`: main's live state with every pending optimistic patch applied in start order (TASK-204.2). `withLiveSnapshot` clears the transcript record only when main's live selection changes. App shows the transcript only when the record's thread is the shown thread (`selectedTranscriptForSession`, `App.tsx` :274). Otherwise `isTranscriptLoading` is true and the timeline shows `TranscriptSkeleton` (`conversation-timeline.tsx` :257). The skeleton's text "Loading transcript..." sits inside `aria-hidden="true"`, so screen readers and role-based test queries cannot see it today.
- View switches go through `createViewSwitch` (`view-switch.ts`, TASK-204.3). It runs `runStateAction` with key `ACTIVE_VIEW_KEY`, `replacePending: true` and `activeViewPatch(view)`. It keeps `newest`, the newest pending view, and skips a click on that view. A failure of the newest switch shows in `ViewSwitchErrorAlert`, which App renders in both layouts.
- The composer already has a busy mode: `ComposerPanel` sets `aria-busy` on `footer.composer` and `inert` on its inner `.conversation--composer` while `preparingTaskDraft` is true (`composer-panel.tsx` :188).
- The slow-main hook wraps a channel's handler. With `hold`, every call waits before the real handler runs, and release frees them in arrival order. With `delayMs`, each call waits its own timer, started when it arrives (`tests/helpers/electron-app.ts` :2366).

## Spikes

Spike 1, run in `/tmp/spike-204-4` on 2026-12-11. I bundled the worktree's real `desktop-app-state.ts`, `contracts/desktop-state.ts` and `state-patches.ts` with the repository's esbuild. I wrote draft versions of `selectThreadPatch` and `selectWorkspacePatch` as in "Decisions" below, and drove the hydration reducer. "Pending" means the shown thread is not main's live thread. All 22 checks passed:

1. Thread A open with draft "a draft" and one queued message. Clicks on B, C and D: after each, the shown thread is the one clicked, pending is true, the transcript is loading, the draft is empty and no queued message is shown.
2. Main then pushed B, published B's transcript, answered B, pushed C and answered C. After each step the shown thread stayed D, pending stayed true, the transcript stayed loading and the draft stayed empty.
3. Main pushed D before answering: pending became false, and D's own draft "d draft" and queued message were shown, because B's and D's patches change nothing once main has that thread. The transcript stayed loading until D's transcript arrived. After D's answer no overlay was left.
4. Every shown selection from the D click to the end was D (8 renders). No flip back.
5. A pending view switch to `scheduled`, then a click on A: the shown view was `threads` with A. Main answered the view request (view `scheduled`, thread D) first: still `threads` with A. Then the selection answer: `threads` with A, no overlay left.
6. A click on the open thread A kept A's draft and queued message and was not pending.
7. A failed click on C (overlay removed, no state): the window showed A again, with A's draft. The core scenario "a failed thread or project click goes back and shows the error" proves the same on the real window, with the slow-main hook's `failWith`, which rejects without running main's handler, so main stays on its thread.
8. Project patches: an empty project selected no thread; a project with an archived thread X and a thread Y selected Y; a click on the selected project kept thread A.

Spike 2, same folder, run in Electron's Chromium through Playwright's `_electron`. A textarea inside an `inert` element: `focus()` left focus on the previously clicked button, and typed text did not reach the textarea. A focused textarea whose parent became `inert` also took no typed text. Playwright's `isEditable()` still returned `true` for it, so the tests check typed input, not `toBeEditable`.

Spike 3: Node timers with the same delay, started 5 ms apart, fired in start order. With `delayMs` on two channels, calls therefore reach main's queue in arrival order across channels. A `hold` on two channels does not: release frees one channel's calls before the other's. So the scenario that mixes view and thread requests uses `delayMs`, and the other scenarios hold one channel only.

Spike R1, run in `/tmp/spike-204-4-r1` on 2026-12-11 for review fix round 1. It uses the same bundling as spike 1 with the PR's real `selectThreadPatch` and `selectWorkspacePatch`. With Alpha live, a click on Bravo and then on Alpha showed Alpha with the draft `""`, and the PR's rule (final shown thread against live thread) said not pending. When main then ran the Bravo request, the old rule flipped to pending again, and after main ran the Alpha request it flipped back. The step rule stayed pending from the Bravo click until main was back on Alpha with Bravo answered. In every row where the step rule said not pending, the shown draft was main's real draft ("a draft"). A click on the open thread alone, a view switch alone, and two failed project clicks were not pending under both rules.

Spike R2, run in `/tmp/spike-204-4-r2` on 2026-12-11 for review fix round 2. Part 1 ran the real reducer, `selectThreadPatch`, `isSelectionPending` and `shouldAdoptComposerSnapshot`, with a copy of the draft hook's hydrate logic. With Alpha live (draft "saved a draft", nonce 5), clicks on B and back to A: when B was rejected the selection stopped being pending, but the composer stayed `""`. It stayed `""` after A was also rejected. When A succeeded instead, the composer was blank and editable between B's rejection and main's next push, so a save from that gap would overwrite A's draft. With nonce `-1` on the cleared state, the composer showed "saved a draft" right after B's rejection, in both cases. Part 2 ran a small React component in Electron's Chromium. Setting a textarea's value with the native setter, dispatching `input`, and clicking a button in one `evaluate` call ran the debounce effect before the click handler. The edit was still pending when the key changed, in 20 of 20 runs.

## Goals / Non-Goals

**Goals:**

- A thread or project click shows its result at once and still reaches main, through the shared action helper.
- No flip back from older states. The newest click wins. Main's own newer selection still wins once every click has settled.
- No draft, attachment or queued message of one thread is ever shown under another thread, and nothing typed during a switch lands on the wrong thread.
- A thread click replaces a pending view switch, and the reverse.
- No change to main, preload or the IPC contract.

**Non-Goals:**

- Main's wait for the thread's pi and history inside its action queue (TASK-281.8).
- Sidebar toggles, composer actions and settings (TASK-204.5 to TASK-204.8).
- Main-side selections (a notification click, an extension opening a thread, archive). They keep working as today and reach the window by push.
- Knowing the new thread's draft before main answers. The state holds only the open thread's draft, so the composer waits for main.

## Decisions

### One navigation helper for views, threads and projects

`view-switch.ts` changes from one switcher to one navigation helper:

```ts
export type SwitchView = (view: AppView) => void;
export interface Navigation {
  readonly switchView: SwitchView;
  readonly selectThread: (target: WorkspaceSessionTarget) => void;
  readonly selectWorkspace: (workspaceId: string) => void;
}
export function createNavigation(deps: {
  readonly runStateAction: RunStateAction;
  readonly setActiveView: (view: AppView) => Promise<DesktopAppState>;
  readonly selectSession: (target: WorkspaceSessionTarget) => Promise<DesktopAppState>;
  readonly selectWorkspace: (workspaceId: string) => Promise<DesktopAppState>;
}): Navigation;
export function useNavigation(
  api: PiDesktopApi | undefined,
  runStateAction: RunStateAction,
): Navigation;
```

`createViewSwitch` and `useViewSwitch` are removed. The helper keeps one `newest: { readonly id: string } | undefined`, shared by all three. The id is `view:<view>`, `thread:<workspaceId>:<sessionId>` or `workspace:<workspaceId>`. Each call works like today's switcher: when `newest?.id` equals its id it returns at once and sends nothing. Otherwise it sets `newest` to a new object, calls `runStateAction({ key: ACTIVE_VIEW_KEY, label: "", replacePending: true, optimistic, run })`, and clears `newest` when that promise settles and `newest` is still its object. The patches are `activeViewPatch(view)`, `selectThreadPatch(target)` and `selectWorkspacePatch(workspaceId)`. `useNavigation` returns `useMemo(() => api ? createNavigation({ runStateAction, setActiveView: (v) => api.setActiveView(v), selectSession: (t) => api.selectSession(t), selectWorkspace: (id) => api.selectWorkspace(id) }) : noop navigation, [api, runStateAction])`.

Why one helper with one key: a thread or project selection is also a view change, because main sets `activeView: "threads"`. Sharing `newest` makes a thread click replace a pending view switch. Without it, after Scheduled -> thread B -> Scheduled the second Scheduled click would be skipped, because `newest` would still be the first Scheduled switch, and the window would stay on B. Sharing the tracker key with `replacePending` means only the newest click can report a failure, and its failure shows in the existing `ViewSwitchErrorAlert` at the top of the window. Alternative: a separate key and `newest` for selections. Rejected: the two would have to tell each other about every click.

### The selection patches

In `state-patches.ts`:

- `selectThreadPatch(target)`: when the target thread is not in the state, return the state unchanged. When the state already has that thread selected, return `activeViewPatch("threads")(state)`. Otherwise return the state with `selectedWorkspaceId`, `selectedSessionId`, `activeView: "threads"`, `composerDraft: ""`, `composerAttachments: []`, `queuedComposerMessages: []`, `editingQueuedMessageId: undefined` and `lastError: undefined`.
- `selectWorkspacePatch(workspaceId)`: when the project is not in the state, return it unchanged. When the project is already selected, return `activeViewPatch("threads")(state)`. Otherwise select the project and its first session without `archivedAt` (or `""`), with `activeView: "threads"` and the same cleared per-thread fields.

Since review fix round 2, the cleared fields also set `composerDraftSyncNonce` to `-1` and `composerDraftSyncSource` to `"selection"`. Main's nonces start at 0 and only grow, so `-1` never equals a real nonce. The draft hook records `-1` while it shows the cleared draft. When the last overlay that clears goes away, it sees a real nonce again and loads main's draft, even when main's state did not change (spike R2). Without this, a click on Bravo and back to the open Alpha, with the Bravo request rejected, left the composer blank and editable.

Clearing the per-thread fields hides the old thread's draft, attachments, queued messages and error under the new thread. Because a patch re-runs on every new live state, it stops clearing as soon as main's live state has the target selected (spike 1, step 3). From then on the window shows main's real values for that thread. The project patch picks the thread the way main does; if main picks another one, main's answer wins once it settles.

### Selection pending: transcript and composer

`DesktopAppSession` gains `readonly selectionPending: boolean`. `isSelectionPending(model)` applies the pending patches to the live snapshot one by one, and returns true as soon as one of the steps shows a thread other than main's live thread (review fix round 1). Comparing only the final shown thread is not enough: after "click Bravo, then back to the open Alpha", the final thread equals main's, but Bravo's patch has already cleared Alpha's draft (spike R1). With the step rule, whenever the selection is not pending, no patch clears a field, so the window shows main's real values.

In `App.tsx`:

- `transcriptFailed` is `null` while `desktop.selectionPending`, because a failure then belongs to main's old thread.
- `isTranscriptLoading` is `Boolean(selectedSession) && (desktop.selectionPending || (!selectedTranscriptForSession && !transcriptFailed))`.
- `ComposerPanel` gets `loadingThread={desktop.selectionPending}`. In `composer-panel.tsx` the footer's `aria-busy` and the inner `inert` become `preparingTaskDraft || loadingThread`. The "Preparing task..." hint stays tied to `preparingTaskDraft` only.

`TranscriptSkeleton` loses `aria-hidden="true"` and the hidden "Loading transcript..." span. Its root gets `role="status"` and `aria-label="Loading history..."`. Its `data-testid="transcript-skeleton"` stays. This status also shows at startup while the first transcript loads.

How drafts stay with their thread: `handleSelectSession` still flushes the open thread's pending draft write before it starts the selection, and main's queue runs that write before the selection. Since review fix round 1, the draft hook also sends the pending write whenever the shown thread changes, in place of dropping it. That covers project clicks and thread changes made by main. The write names its own thread, and main stores drafts per thread. While the selection is pending, the shown `composerDraft` is `""` (patch), so the draft hook loads `""` for the new thread. The composer is `inert`, so no local edit can start. When main has the new thread selected and has answered every earlier click on another thread or project (see `isSelectionPending` above), no patch clears any more, the draft and a new nonce with source `"selection"` arrive, and the hook adopts the new thread's draft. Alternative: let the user type during the switch. Rejected: main's `"selection"` sync then replaces the typed text with the saved draft, or the typed text has to be merged into a draft the renderer has not seen yet.

### Call sites

- `App.tsx`: `const navigation = useNavigation(api, runStateAction); const switchView = navigation.switchView;` replaces `useViewSwitch` (:140). `handleSelectSession` keeps its first three steps and calls `navigation.selectThread(target)` in place of `updateSnapshot(...)`. `useWorkspaceMenu` gets `selectWorkspace: navigation.selectWorkspace` in its params.
- `use-workspace-menu.tsx`: `UseWorkspaceMenuParams` gains `readonly selectWorkspace: (workspaceId: string) => void`. The local `selectWorkspace` function is removed, and the hook returns the given one as `selectWorkspace`, so the sidebar and command palette callers do not change.
- `use-new-thread-controller.tsx` does not change. It keeps its `switchView: SwitchView` input, and the `SwitchView` type stays in `view-switch.ts`.

After this, `rg -n "api\.(selectSession|selectWorkspace|setActiveView)" apps/desktop/src` lists only `view-switch.ts`.

## Risks / Trade-offs

- [Typing during a switch is not kept] While a selection waits for main, the composer takes no input. With a normal main this lasts a few milliseconds. With a busy main the user sees the busy composer and the "Loading history..." status, and can type once main answers.
- [A thread load error shows twice] When main selects the thread but cannot load it, its answer carries an action error. The top alert shows it, and the composer shows the thread's `lastError` as today. This is rare, and both messages are true.
- [Reads for the new thread start before main has selected it] The side panel, extension views and turn changes follow the shown thread, so they ask main about the new thread at once. They name the thread in each request and do not depend on main's selection.
- [A test hold reorders requests] Holding two channels and releasing them reorders calls across channels (spike 3). The real queue keeps arrival order. The scenario that mixes view and thread requests uses delays instead.
- [The overlay hides a main-side selection while a click is pending] For example, a notification click in main while this window's click waits. The window shows main's selection once its own click settles. The end state is main's.

## Migration Plan

Renderer only. No persisted data, contract or main change. Rollback is reverting the change.
