# Design

## Context

TASK-204.2 built the shared action helper: `createStateActionRunner` / `runStateAction` and `runAction` in `apps/desktop/src/app/actions/use-desktop-actions.ts`, with the tracker in `action-tracker.ts`. TASK-204.3 to TASK-204.8 moved renderer actions onto it. This change locks that in with a guard, moves the last three bypasses, gives each reported error one owner, and proves the main flows with main slowed.

## Spikes and checks (run before writing this design)

All spikes ran outside the worktree, in `/tmp/t204spike`. `repo/` there is a `git archive HEAD` copy of this branch, with `node_modules` and `packages/*/dist` linked from the primary checkout.

1. Naive scan. `/tmp/t204spike/scan.mjs` (from the lead) flags calls to the 74 state methods that are not inside any `run:` property. It reports 22 sites. Eight are false positives: `deps.*`, `input.setActiveView`, `wsMenu.*` are not `PiDesktopApi` values.
2. Typed scan. `/tmp/t204spike/typed-scan.mjs` builds a TypeScript program from `apps/desktop/tsconfig.json`, resolves each property name with the type checker, and keeps only symbols declared as `PiDesktopApi` members returning `Promise<DesktopAppState>` (74 members). It accepts a use only when an enclosing function is the `run` property of an object literal whose contextual type is `StateActionRequest`. Result: 14 sites, no false positives, 1.4 s. The 14 sites: `getState` (desktop-app-state.ts), 3 in `app/actions/view-switch.ts`, 5 in `use-thread-actions.ts` (the local `run(key, label, action)` wrapper), 2 in `sidebar.tsx` (reorder), 1 in `workflow-board.tsx`, 1 in `use-tree-fork-modals.tsx`, 1 `updateComposerDraft` in `use-composer-draft-sync.ts`.
3. No call inside `runAction`. The typed scan with only `StateActionRequest` as an accepted request type reports no state method inside a `runAction` callback. So the rule needs only `StateActionRequest`. That is also right: `runAction` drops the returned state.
4. No non-call uses. `/tmp/t204spike/refs.mjs` lists every reference to a state member that is not a call (method passed as a value, destructuring, shorthand). It finds none.
5. Prototype of the guard. `/tmp/t204spike/proto/check.mjs` implements the rule of Decision 1 and runs on a fixture project (`proto/fixture`). It flags all six bad samples (direct call, untyped `run:` object, method read as value, destructuring, element access, call through `window.piApp`). It accepts a call in `run` of a `runStateAction` request, a nested call inside `run`, a request built by `(desktopApi) => ({ ..., run: () => desktopApi.x() })` for a parameter typed `(api: PiDesktopApi) => StateActionRequest`, a `run() {}` method in a literal returned as `StateActionRequest`, `getState`, and a method returning `Promise<string>`. On `repo/` it reports exactly the 9 real bypasses (the 14 above minus the exemptions). Time: 1.9 s.
6. Wrapper refactor. In `repo/`, rewriting `use-thread-actions.ts` to the request-builder form of Decision 2 clears its 5 sites, and `tsc -p apps/desktop/tsconfig.json --noEmit` still passes.
7. Missing dependencies hide calls. Run on the worktree itself (no `node_modules`, no built packages), the typed scan still reports the same 14 sites but resolves only 85 of 87 state method uses. With the dependencies, unresolved imports under `apps/desktop/src`: 0. Without them: 190. So the guard throws when an import does not resolve (Decision 1). `pnpm check` runs `lint` (which runs `build:shared`) before `test:baseline`, so the packages are built there.
8. Where main reports errors. `withActionErrorScope` (`electron/application/action-error-scope.ts`) wraps the IPC handlers that use `run` and `immediate` in `electron/ipc/register-desktop-ipc.ts`, and `pickWorkspace`. Only `withError` and `withSessionError` in `app-store.ts` call `recordActionError`. Thread errors live in `sessionErrorsBySession` (`electron/conversation/session-state-map.ts`, in memory, not persisted). `projectStateForView` derives `lastError` from it for the selected thread (`app-store.ts` around line 1185), and `window-owner.ts` `projectState` calls `projectStateForView` for every reply and every push to a window. `loginProvider` uses `runUnscopedStateAction` with no error scope.
9. Pushes arrive before replies. `withError` calls `emit()`, which pushes state to the window during the request (`window-owner.ts` `publishState`), before the reply. So a renderer-side list of "errors my helper received" would let the banner flash the error until the reply lands. Decision 4 avoids this by deciding ownership in main.
10. AsyncLocalStorage reaches late work. A Node spike: a timer started inside `als.run(store, ...)` still sees `store` after `run` has returned. So an error recorded by background work that a request started (for example hydration) would look like the request's own error. Decision 4 closes the scope when the request answers.
11. Draft autosave records no error. `updateComposerDraft` in `electron/conversation/app-store-composer.ts` never calls `withError`, so its exemption from the guard cannot hide an error.
12. Streaming and stop in the core lane. `tests/helpers/scripted-openai-server.ts` supports a `{ chunks, pause }` reply: it streams the first chunk and waits for `pause`. `tests/helpers/scripted-model.ts` seeds an agent dir for it. Streaming reaches the window by state pushes, not by invoke replies, so a slowed handler does not delay it.
13. The slow hook does not survive a restart. `slowMainIpc` wraps handlers inside the running main process (`tests/helpers/electron-app.ts`). A relaunch starts clean, so the walkthrough applies it again after the restart. The hook keeps a per-channel `replyCount`, which Decision 7 reads.

## Decision 1: The guard is a typed TypeScript scan in `scripts/`

New file `scripts/check-action-helper.mjs`, next to `check-renderer-boundary.mjs`. It imports `typescript` like the other guards. It exports `actionHelperBypasses(root)`, which returns an array of strings `"<path relative to root, / separators>:<line>: <method>"`. Run as a script (same `process.argv[1]` pattern as `check-timeline-owner.mjs`), it prints the list and sets `process.exitCode = 1` when it is not empty.

Algorithm (it is the prototype at `/tmp/t204spike/proto/check.mjs`, cleaned up):

1. Read `apps/desktop/tsconfig.json` under `root` with `ts.readConfigFile` and `ts.parseJsonConfigFileContent`; throw on config errors. Build `ts.createProgram(parsed.fileNames, parsed.options)` and get its type checker.
2. Find `interface PiDesktopApi` in `apps/desktop/contracts/ipc.ts`; throw if missing. A member is a state method when `checker.typeToString(checker.getReturnTypeOfSignature(checker.getTypeAtLocation(member).getCallSignatures()[0]))` is `"Promise<DesktopAppState>"`. Keep a `Map<member declaration node, method name>`.
3. Scan every source file of the program whose path is under `apps/desktop/src/` and not under `apps/desktop/src/app/actions/`.
4. In each scanned file, for every `ImportDeclaration` and `ExportDeclaration` with a module specifier, throw `Error("<file>: import <specifier> does not resolve; build the shared packages first (pnpm build:shared)")` when `checker.getSymbolAtLocation(specifier)` is undefined.
5. Visit every node. Its name node is `node.name` for a `PropertyAccessExpression`, `node.argumentExpression` for an `ElementAccessExpression`, and `node.propertyName ?? node.name` for a `BindingElement`. If `checker.getSymbolAtLocation(nameNode)?.declarations` contains a state method declaration, the node is a use of that method.
6. A use is allowed when the method is `getState`, or when the method is `updateComposerDraft` and the file is `apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts`, or when an ancestor function is "in run position". A function is in run position when (a) its parent is a `PropertyAssignment` named `run` whose initializer is the function, or it is a `MethodDeclaration` named `run`, and (b) the object literal holding it has a contextual type (`checker.getContextualType(objectLiteral)`) whose `aliasSymbol ?? symbol` is named `StateActionRequest`. Walk up through every function ancestor, so nested callbacks inside `run` count.
7. Every other use is reported.

There is no list of allowed call sites. The three exemptions are rules from the user's decision.

Why a script and not an ESLint rule: the repo's guards already live in `scripts/` with `node:test` self-tests (`check-timeline-owner`, `check-renderer-boundary`), and a script needs no ESTree-to-TypeScript node mapping. Why typed: spike 1 shows a syntax-only rule flags wrappers and props that merely share a method name.

Known limit, accepted: an object literal typed as `StateActionRequest` that is never passed to the helper would pass. That needs deliberate effort and is not the mistake the guard exists for.

Test file `scripts/check-action-helper.test.mjs`, added to the `test:guards` script in the root `package.json` (append it to the list). Three tests:

- `a call outside the action helper fails the check`: write a fixture project into `mkdtempSync(path.join(os.tmpdir(), "action-helper-"))`: `apps/desktop/tsconfig.json` (`{"compilerOptions":{"strict":true,"target":"ES2022","module":"ESNext","moduleResolution":"Bundler","noEmit":true,"lib":["ES2022","DOM"]},"include":["src"]}`), `apps/desktop/contracts/desktop-state.ts`, `apps/desktop/contracts/ipc.ts` (a `PiDesktopApi` with `getState(): Promise<DesktopAppState>`, `archive(id: string): Promise<DesktopAppState>` and `ping(): Promise<string>`), `apps/desktop/src/app/actions/use-desktop-actions.ts` (`StateActionRequest` and `RunStateAction` types), and `apps/desktop/src/features/sample.ts` with the good and bad samples of spike 5, without the `window.piApp` cast sample, so it has exactly five bad samples (copy `/tmp/t204spike/proto/fixture/apps/desktop/src/features/sample.ts` as the model; the fixture text goes inline in the test). The prototype accepts all three extra files below as the scenario says (checked). Add `updateComposerDraft(draft: string): Promise<DesktopAppState>` to the fixture `PiDesktopApi`, and three more fixture files that each call a state method directly: `apps/desktop/src/app/actions/helper.ts` (calls `api.archive`), `apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts` (calls `api.updateComposerDraft`) and `apps/desktop/src/features/other-draft.ts` (calls `api.updateComposerDraft`). Assert the result equals exactly the five bad lines in `sample.ts` (direct call, read as value, destructuring, element access, untyped `run:` object) for `archive`, plus the one line in `other-draft.ts`. Then add `import "./missing";` to a second fixture file and assert `actionHelperBypasses` throws with `/does not resolve/`.
- `the renderer calls main for app state only through the action helper`: call `actionHelperBypasses(repoRoot)` and assert it returns `[]`. To prove the scan saw the real API, export a second function `stateMethodNames(root)` from the module (the method names of step 2, built from the same program code) and assert it contains `submitComposer`, `selectSession`, `forkThread`, `reorderPinnedSessions` and `respondToHostUiRequest`.
- `pnpm check runs both renderer IPC guards`: read the root `package.json`; assert `scripts["test:guards"]` contains `scripts/check-action-helper.test.mjs` and `scripts/renderer-sync-ipc.test.mjs`, `scripts["test:baseline"]` contains `pnpm test:guards`, and `scripts.check` contains `pnpm test:baseline`.

The existing `scripts/renderer-sync-ipc.test.mjs` stays unchanged and covers the `sendSync` half of the backlog criterion.

## Decision 2: The thread menu wrapper builds full requests

In `apps/desktop/src/features/threads/hooks/use-thread-actions.ts`, replace the local `run(key, label, action, optimistic)` with:

```ts
const start = (request: (desktopApi: PiDesktopApi) => StateActionRequest) => {
  if (!api) return;
  void runStateAction(request(api)).catch(logUnexpectedActionError);
};
```

Each of the five callers passes `(desktopApi) => ({ key, label, run: () => desktopApi.<method>(...), optimistic })` with the same key, label and optimistic patch as today (`optimistic` only for pin and rename). Import `type StateActionRequest` from `use-desktop-actions`. Spike 6 shows the result type-checks and passes the guard.

`app/actions/view-switch.ts` is not changed: it is in the exempt helper folder.

## Decision 3: The three bypasses move onto the helper

New keys in `apps/desktop/src/app/actions/action-keys.ts`:

- `SIDEBAR_REORDER_KEY = "sidebar-reorder"`
- `forkThreadKey = (workspaceId: string, sessionId: string) => \`fork-thread:${workspaceId}:${sessionId}\``

The approval button reuses the existing `hostUiResponseKey`.

### Sidebar reorder (`apps/desktop/src/features/threads/sidebar.tsx`)

- Delete `applyOptimisticReorder`. A helper that takes the main call as a function argument would put the call outside a request literal, and the guard would flag it. So `handleDragEnd` writes the request literal itself, with the shared fields from a small function:

  ```ts
  const reorder = (field: "workspaceOrder" | "pinnedSessionOrder", order: readonly string[]) => ({
    key: SIDEBAR_REORDER_KEY,
    label: "Saving order...",
    replacePending: true,
    optimistic: (state: DesktopAppState) => ({ ...state, [field]: order }),
  });
  void runStateAction({
    ...reorder("pinnedSessionOrder", newOrder),
    run: () => api.reorderPinnedSessions(newOrder),
  }).catch(logUnexpectedActionError);
  void runStateAction({
    ...reorder("workspaceOrder", newOrder),
    run: () => api.reorderWorkspaces(newOrder),
  }).catch(logUnexpectedActionError);
  ```

  The object literal passed to `runStateAction` is contextually typed `StateActionRequest`, also with the spread, so the guard accepts `run` (checked with the prototype guard).

- `replacePending: true` lets a second drag start while the first is pending. The optimistic patch keeps the new order on screen until main answers, so the row does not snap back. On failure the helper drops the patch and the old order shows again. The helper never restores a whole older snapshot, so the concern in the old comment (an old model catalog) does not apply.
- Feedback: `const reorderStatuses = useActionStatuses([SIDEBAR_REORDER_KEY])`. Render `<ActionPendingIndicator statuses={reorderStatuses} />` in the Threads section header's `.section__tools`, before the grouping control's indicator. Add `SIDEBAR_REORDER_KEY` to the key list of `threadsHeaderStatuses`, so its error shows in the existing `ActionErrorAlert` under the header.
- Remove `setSnapshot` from the sidebar. Checked in `sidebar.tsx` at design time: the `applySnapshotIfNewer` import (line 116) and the `setSnapshot` prop (type at line 159, destructured at line 284) are used only by `applyOptimisticReorder` (lines 656 to 663). So delete the `applySnapshotIfNewer` import, the `setSnapshot` field of the props interface, its destructuring, and `setSnapshot={setSnapshot}` at the `<Sidebar>` in `App.tsx` (line 949; it is the only `<Sidebar>`). Keep the `Dispatch` and `SetStateAction` imports (lines 187 and 248 still use them) and the `DesktopAppState` import (the optimistic patch uses it).

Project drag in a test: with two empty project folders, both show as folder rows in either grouping (`showFolderRow`). The drag handle is the folder's `.workspace-row__select` button (dnd-kit `PointerSensor`, 5 px activation distance). The drop target is the folder whose header center is closest to the pointer (`headerCollision`), so moving the pointer to the center of Alpha's `.workspace-row__select` in steps drops Beta before Alpha. The folder rows in order are `window.locator("[data-testid=workspace-list] > .workspace-group[data-workspace-id] .workspace-row__name")`.

### Fork dialog (`apps/desktop/src/features/conversation/hooks/use-tree-fork-modals.tsx`)

- Add `readonly runStateAction: RunStateAction;` to `UseTreeForkModalsParams`; pass `runStateAction` from `App.tsx` (the `useTreeForkModals({...})` call).
- Remove `submitting` and `error` from `ForkModalState` (it keeps `open`, `sourceMessageIndex`, `messagePreview`). Add `forkSource?: { workspaceId: string; sessionId: string }` to it, set by `openForkModal` from the selected workspace and session.
- `const forkKey = forkModalState.forkSource ? forkThreadKey(forkModalState.forkSource.workspaceId, forkModalState.forkSource.sessionId) : ""` and `const [forkStatus] = useActionStatuses(forkKey ? [forkKey] : [])`. Return `forkSubmitting = forkStatus?.phase === "pending"` and `forkError = forkStatus?.phase === "failed" ? forkStatus.error : undefined` from the hook.
- `handleForkSubmit` builds `input` as today and calls `void runStateAction({ key: forkKey, label: "Forking...", run: () => api.forkThread(input) }).then((outcome) => { if (outcome.kind !== "succeeded") return; setForkModalState({ open: false, sourceMessageIndex: -1 }); focusComposer(); }).catch(logUnexpectedActionError)`.
- `closeForkModal` does nothing while `forkSubmitting`; otherwise it calls `dismissAction(forkKey)` when `forkKey` is set and closes the dialog. `openForkModal` also calls `dismissAction` for the new key, so an old error does not show.
- In `App.tsx`, pass `submitting={forkSubmitting}` and `error={forkError}` to `ForkModal`. `fork-modal.tsx` does not change; its `fork-modal-error` area shows the error.

### Approve designs (`apps/desktop/src/features/workflows/workflow-board.tsx`)

- `WorkflowPane` gets two props: `api: PiDesktopApi | undefined` and `runStateAction: RunStateAction`. `App.tsx` passes `api={api}` and `runStateAction={runStateAction}` at `<WorkflowPane ... />`.
- `onApproveDesigns` returns early when `!api`, then for each approval: `void runStateAction({ key: hostUiResponseKey(lead.workspaceId, lead.sessionId, requestId), label: "Approving...", run: () => api.respondToHostUiRequest(lead.workspaceId, lead.sessionId, { requestId, confirmed: true }) }).catch(logUnexpectedActionError)`. `window.piApp!` is no longer used.
- In `WorkflowBoard`: `const approvalStatuses = useActionStatuses(approvals.map((a) => hostUiResponseKey(a.lead.workspaceId, a.lead.sessionId, a.requestId)))` and `const approving = isActionBusy(approvalStatuses)`. The button gets `disabled={approving}` and `aria-busy={approving || undefined}`. Directly after the button render `<ActionPendingIndicator statuses={approvalStatuses} />` and `<ActionErrorAlert statuses={approvalStatuses} />`, all inside `workflow-designs`.

## Decision 4: One owner per error, decided in main per window

The user's rule: when a window starts an action through the helper, that action's failure belongs to the helper's inline alert; the banner shows only errors no action owns; no text matching.

Mechanism:

1. `electron/application/action-error-scope.ts`:

   ```ts
   interface ActionErrorScope {
     readonly ownerWindowId?: number;
     readonly errors: string[];
     open: boolean;
   }
   const scope = new AsyncLocalStorage<ActionErrorScope>();

   /** The window whose still-running request recorded the error, if any. */
   export function recordActionError(message: string): number | undefined {
     const current = scope.getStore();
     if (!current?.open) return undefined;
     current.errors.push(message);
     return current.ownerWindowId;
   }

   export async function withActionErrorScope(
     action: () => Promise<DesktopAppState>,
     ownerWindowId?: number,
   ): Promise<DesktopAppState> {
     const current: ActionErrorScope = { ownerWindowId, errors: [], open: true };
     let state: DesktopAppState;
     try {
       state = await scope.run(current, action);
     } finally {
       current.open = false;
     }
     const actionError = current.errors.at(-1);
     return actionError === undefined ? state : { ...state, actionError };
   }
   ```

   Closing the scope (spike 10) means an error from background work started by the request has no owner and goes to the banner. The existing `action-error-scope.spec.ts` tests keep passing: the second parameter is optional.

2. `electron/ipc/register-desktop-ipc.ts`: `run`, `immediate` and the `pickWorkspace` handler pass `event.sender.id` as `ownerWindowId`. This is the same number as `window.webContents.id` in `window-owner.ts`.
3. `electron/conversation/session-state-map.ts`: export `interface SessionError { readonly message: string; readonly ownerWindowId?: number }` and type `sessionErrorsBySession` as `Map<string, SessionError>`.
4. `electron/application/app-store.ts`:
   - `withError`: `const ownerWindowId = recordActionError(message);` and store `{ message, ownerWindowId }` for the selected thread. `withSessionError`: the same for its `sessionRef`.
   - Every other `sessionErrorsBySession.set(key, text)` stores `{ message: text }` (the compatibility issue sites, the `runFailed` site, `handleSelectedSessionHydrationError`, and the `setSessionError` host callback). The `getSessionError` host callback returns `.get(...)?.message`, so its signature does not change.
   - `resolveSelectedSessionError` returns `SessionError | undefined`. Its callers that set `lastError` use `?.message`.
   - `projectStateForView(view, state, previousView, viewerWindowId?: number)`: where it sets `lastError` from the selected thread's error, also set `lastErrorShownInline: sessionError?.ownerWindowId !== undefined && sessionError.ownerWindowId === viewerWindowId ? true : undefined`. Set the field explicitly in both cases, so a spread of an earlier projection cannot carry it over. The global `lastError` (no thread selected) is not tagged: the composer banner shows only in the thread view, where `lastError` always comes from the thread.
5. `electron/windows/window-owner.ts`: add `viewerWindowId?: number` to `WindowStateOwner.projectStateForView`, and `projectState` passes its `webContentsId`. Other callers pass nothing, so `getState` after a reload shows the error in the banner (the helper's alert is gone after a reload too).
6. `apps/desktop/contracts/desktop-state.ts`: after `lastError`, add `/** True only in the window whose own request reported lastError; that window's action helper shows it inline. */ readonly lastErrorShownInline?: boolean;`.
7. Renderer:
   - `App.tsx`, the composer panel's `lastError` prop (now `lastError={snapshot.lastError}` near line 1205): pass `snapshot.lastErrorShownInline ? undefined : snapshot.lastError`.
   - `features/conversation/hooks/use-session-composer.tsx`: the two local writes of `lastError` (the `/tree` command error and `setComposerLimitError`) also set `lastErrorShownInline: undefined`, so a stale flag from main cannot hide a local error.

Why not a renderer list of claimed error ids: spike 9, the banner would flash. Why not compare message text: the user ruled it out. Why per window: a second window showing the same thread did not see the inline alert, so its banner still shows the error.

Window-set error check: `composer-error-owner.spec.ts` sends `/name` again so the flag is true for the thread, then sends `/tree extra`. The window refuses it in `use-session-composer.tsx` (`parseTreeComposerCommand` returns "/tree does not take arguments.") and writes `lastError` locally with `lastErrorShownInline: undefined`, so the banner shows it. Without item 7 the stale flag from main would hide it.

Two-window check: new test `a send error shows inline in the sending window and in the banner of another window on the same thread` in `apps/desktop/tests/core/multi-window.spec.ts`. It uses that file's `openWindowViaShortcut` and `expectSelected`, like `mirrors composer draft updates when the same thread is open twice`. The "/name" error comes from `withSessionError` (`app-store-composer.ts` line 1169), so both windows get it through `sessionErrorsBySession`, and only the sender's projection carries the flag.

Effect on other windows and requests: an error recorded by another window's request, by a run failure event, by an extension compatibility event, or after the request answered has no owner for this window, so the banner shows it as today.

## Decision 5: Banner lookups that now target the inline alert

Errors that a helper action of the window reports now show only inline. Existing banner lookups for such errors move to the inline alert of the action that started them. Expected moves (from reading which requests record each error):

| Spec and line                                                                                                                   | Error                                                     | Started by                                                     | New lookup                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `composer-draft-sync.spec.ts:461, 529, 540`                                                                                     | "Add a thread title after /name."                         | send                                                           | `composer-action-errors`                                                                                       |
| `transcript-annotations.spec.ts:201`                                                                                            | "Simulated send failure"                                  | send                                                           | `composer-action-errors`                                                                                       |
| `runtime-process.spec.ts:1629`                                                                                                  | "pi is not ready yet. Send the command again once it is." | send                                                           | `composer-action-errors`                                                                                       |
| `extension-command-compatibility.spec.ts` second `toContainText` of the first test (the "local block" attempt, around line 115) | terminal-only message from learned compatibility          | send                                                           | `composer-action-errors`                                                                                       |
| `composer-image-limits.spec.ts:107, 116`                                                                                        | image limit messages from "Attach files"                  | attachment pick                                                | `composer-action-errors`, with `toContainText` instead of `toHaveText` (the alert also holds a Dismiss button) |
| `session-lease.spec.ts:72`                                                                                                      | "This session is currently open in another pi instance"   | thread selection (hydration is awaited inside `selectSession`) | `window-action-errors`                                                                                         |

`composer-image-limits.spec.ts:142` calls `addComposerAttachments` directly, outside the helper. The error now belongs to that window and shows nowhere. Delete only that banner assertion; keep the `lastError` state assertion and the attachment count.

Expected to stay on the banner: `new-thread-start.spec.ts:143` and `helpers/electron-app.ts:2131` (the New thread screen feeds its banner from its own `composerError`), `tree-command.spec.ts:105` (window-local), `timeline-overflow.spec.ts:311` (run failure event), `composer-image-limits.spec.ts:97` (window-local drop check), and the first attempts in `extension-command-compatibility.spec.ts` (around lines 94 and 181, compatibility event). `toHaveCount(0)` banner checks stay as they are.

Rule for the implementer: run every spec in the table and in the "stay" list. If a positive banner lookup fails only because the error now shows in an inline alert of the action that started it, move that lookup to that alert (`composer-action-errors` for composer actions, `window-action-errors` for view and thread switches). Change no other assertion. Report every moved lookup in the PR.

Decided by the user (option A, 2026-12-12): every helper action owns its error, with no special cases. So the session lease error moves to `window-action-errors` and the "Attach files" image limits move to `composer-action-errors`, although the user's first examples listed them as banner errors. Image limits from a drop or paste stay in the banner: the window sets those itself, and their fate belongs to TASK-281.17. The direct `piApp` banner check at `composer-image-limits.spec.ts:142` is deleted. The PR description lists every moved and deleted check.

## Decision 6: loginProvider stays as it is

Main answers `loginProvider` with `runUnscopedStateAction` and no error scope, because a login can wait a long time for the browser and must not hold the window queue. A login error main catches therefore has no owner: it shows in the composer banner only, and the helper reports success. The error is not duplicated, so the one-owner rule holds. Showing it inline would need the scope around the unscoped call plus a deterministic failing login in the core lane, which no test hook offers today. Left out; it can be a follow-up task.

## Decision 7: The slow-main walkthrough

New file `apps/desktop/tests/core/slow-main-walkthrough.spec.ts` with one test, `the main flows react at once and show pending states while main is slow`. `test.setTimeout(240_000)`. It does not pass `testMode` to `launchDesktop`, so `PI_APP_TEST_MODE` decides (TASK-281.12, .16, .19 found specs that forced background and could not run foreground).

New helper in `tests/helpers/electron-app.ts`: `export async function readMainIpcReplies(harness, channel): Promise<number>`, returning `__PI_TEST_IPC_INVOKE_CONTROL__[channel]?.replyCount ?? 0`. `waitForMainIpcReplies` uses it.

"Before main answered" check: read `const before = await readMainIpcReplies(harness, channel)` right before the step, wait for the reaction with `expect(...)`, then `expect(await readMainIpcReplies(harness, channel)).toBe(before)`. Main answers 2 seconds after the call at the earliest, so a reaction that waited on main cannot pass. No wall-clock deadline is used.

Setup, before slowing main:

- `const userDataDir = await makeUserDataDir();` A `pause` promise with its resolver. `startScriptedOpenAiServer((request) => isTitleRequest(request) ? { text: "Title" } : { chunks: ["Hello ", "world"], pause })` (`isTitleRequest` from `tests/helpers/stop-work-rig.ts`). `seedScriptedModelAgentDir(userDataDir, server.baseUrl)`.
- `launchDesktop(userDataDir, { agentDir, initialWorkspaces: [await makeWorkspace("slow-main-walkthrough")], scrubProviderEnv: true })`; `createNamedThread(window, "Alpha")`, `createNamedThread(window, "Bravo")`; `clickSession(window, "Alpha")` and wait for the header title "Alpha".
- `await slowMainIpc(harness, { channels: "all", delayMs: 2000 })`.

Decided by the user (2026-12-12, during build): the implementer found that a thread's draft shows only when main answers `selectSession` (about 2.9 s with the 2 s delay). The composer hydrates from main's `snapshot.composerDraft`, and the optimistic selection patch does not carry the target thread's draft. While the switch is pending, the composer footer is `aria-busy` and `inert` (`composer-panel.tsx`, `loadingThread`), as TASK-204.4 approved. So the walkthrough checks the title at once, but waits for main's answer before it checks a draft or types. Showing the draft and accepting typing before main answers is the follow-up TASK-281.27 (already filed).

"Wait for the switch answer" means: `await waitForMainIpcReplies(harness, desktopIpc.selectSession, before + 1)` (with `before` read right before the click), then `await expect(window.locator("footer.composer")).not.toHaveAttribute("aria-busy", "true")`.

Steps and their checks (channel in brackets):

1. Draft and switching [`desktopIpc.selectSession`]: fill the composer with "alpha draft". Click Bravo: `.chat-header__title` is "Bravo" before main answered; then wait for the switch answer. Click Alpha: the title is "Alpha" before main answered; then wait for the switch answer, and the composer has "alpha draft".
2. Send [`desktopIpc.submitComposer`]: click Bravo, check the title is "Bravo", and wait for the switch answer. Fill "hello there", click Send. The button named "Send message" has `aria-busy="true"` and a status named `/^Sending/` is visible in `.composer__actions`, before main answered.
3. Stream: `transcript` contains "Hello " and the primary button is named "Stop run".
4. Stop [`desktopIpc.cancelCurrentRun`]: click "Stop run". The button has `aria-busy="true"` and a status named `/^Stopping/` is visible, before main answered. Then the button is named "Send message" again.
5. Settings [`desktopIpc.setActiveView`]: click the sidebar "Settings" button; `settings-surface` is visible before main answered.
6. Theme [`desktopIpc.setThemeMode`]: click the "Appearance" section button. In the radiogroup named "Theme", check "Dark" (`{ force: true }`). Dark is checked, the group has `aria-busy="true"` and a status named `/^Saving theme/` is visible, before main answered. Then click "Back to app" and wait for `composer`.
7. Restart: fill the composer with "kept across restart". `await clearSlowMainIpc(harness)`. Poll `getDesktopState(window)` until `composerDraft` is "kept across restart" and `themeMode` is "dark". `harness.close()`. Relaunch with `launchDesktop(userDataDir, { agentDir, scrubProviderEnv: true })`. The composer has "kept across restart". `getDesktopState(window).themeMode` is "dark". `slowMainIpc(harness, { channels: "all", delayMs: 2000 })` again.
8. Switch after restart [`desktopIpc.selectSession`]: click Alpha; the title is "Alpha" before main answered. Then wait for the switch answer before the test ends, so no switch is left in flight. The walkthrough types nothing after the restart; if a later edit adds typing after a switch, it must wait for the switch answer first.

In `finally`: resolve `pause`, close the harness, close the server.

## Decision 8: Delete updateSnapshot

Delete `updateSnapshot` from `apps/desktop/src/app/desktop-app-state.ts`. Remove its tests from `apps/desktop/tests/unit/desktop-app-state.spec.ts` and its import there. In `apps/desktop/tests/unit/remaining-action-calls.spec.ts`, delete `ALLOWED_UPDATE_SNAPSHOT` and the first part of the test that lists files mentioning `updateSnapshot` (the `mentions` lines); keep the rest. In `apps/desktop/tests/unit/settings-actions-use-helper.spec.ts` and `composer-action-calls.spec.ts`, remove the lines that look for `updateSnapshot` (the identifier check near line 181, and `expect(text).not.toContain("updateSnapshot")` near line 49), so no file mentions the name.

## Size

Review fix round 1 added the scenario "After a reload the banner shows the error the old page owned", so the change has 13 scenarios, one over 12. Keep one change: the work is built, and the PR is in review. The new scenario guards a defect the review found in this change's own error ownership, so it cannot ship apart from it. Splitting now would leave the ownership feature without its reload guard.

## Left out

- `loginProvider` inline error (Decision 6).
- The scheduled tasks view's own `lastError` banner (`scheduled-tasks-view.tsx`): not the composer banner the user named.
- The tree dialog (`navigateSessionTree` returns `{ state, result }`, not `Promise<DesktopAppState>`, so the rule does not cover it) and OS calls that return no app state.
- TASK-281.17: errors the window sets itself still vanish on the next state push.
- Removing the older per-file helper checks (`remaining-action-calls.spec.ts`, `composer-action-calls.spec.ts`, `settings-actions-use-helper.spec.ts`), which the new guard overlaps. They keep passing; removing them is cleanup outside this change.

## Review fix round 1

Review of PR #112 at `c3de4ba5`. The designer checked every finding against the code. Probes ran outside the worktree in `/tmp/t204r1`: `probe.mjs` builds small fixture projects and runs a guard module on them; `fixed.mjs` is a corrected copy of the guard. Accepted: 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12. Refuted: 7.

### Finding 1, 2, 3, 4: the guard (`scripts/check-action-helper.mjs`)

Checked: `node /tmp/t204r1/probe.mjs scripts/check-action-helper.mjs` on the current guard. It reports nothing for `const method = "archive"; api[method]("x")`, for `({ archive } = api)` and `({ archive: a2 } = api)`, and for a local `interface StateActionRequest { run: () => unknown }`. It reports the legal `"run": () => api.archive()` and `run: (() => api.archive())` inside a real helper request. It does not throw for `import("./missing")` in a feature file or for a missing static import under `app/actions/`. All four findings are true.

Fix. `/tmp/t204r1/fixed.mjs` implements the steps below. On the probe it reports exactly the bad uses and throws on both missing imports. With the existing self-test (`scripts/check-action-helper.test.mjs`, pointed at it) all three tests pass, and the real renderer reports nothing (2.2 s). Change `scripts/check-action-helper.mjs` like this:

1. Find the helper type once. After `loadProgram`, get `program.getSourceFile(path.join(root, "apps/desktop/src/app/actions/use-desktop-actions.ts"))` and in it the statement that is an `InterfaceDeclaration` or `TypeAliasDeclaration` named `StateActionRequest`. Throw `Error("StateActionRequest not found in apps/desktop/src/app/actions/use-desktop-actions.ts")` when it is missing. Call it `requestDeclaration`.
2. `isRequestLiteral(literal)` (finding 2): `const type = checker.getContextualType(literal)`; if none, false. `const plain = checker.getNonNullableType(type)`; `const symbol = plain.aliasSymbol ?? plain.symbol`; return `Boolean(symbol?.declarations?.includes(requestDeclaration))`. No name comparison remains.
3. `literalKeys(expression)`: `const type = checker.getTypeAtLocation(expression)`; take `type.isUnion() ? type.types : [type]`; keep each `t` with `t.isStringLiteral() || t.isNumberLiteral()` and map it to `String(t.value)`.
4. `nameText(name)` (finding 3): for an `Identifier`, `StringLiteral`, `NumericLiteral` or `NoSubstitutionTemplateLiteral`, return `name.text`. For a `ComputedPropertyName`, return the single key of `literalKeys(name.expression)`, or `undefined` when there is not exactly one. Otherwise `undefined`.
5. `unwrapOuter(node)` (finding 3): while `node.parent` is a `ParenthesizedExpression`, `AsExpression`, `SatisfiesExpression`, `TypeAssertion` or `NonNullExpression`, set `node = node.parent`; return `node`.
6. `inRunPosition(node)`: walk every function-like ancestor `current`. If it is a `MethodDeclaration`: allowed when `nameText(current.name) === "run"`, its parent is an `ObjectLiteralExpression` and `isRequestLiteral(current.parent)`. Otherwise: `const outer = unwrapOuter(current)`; allowed when `outer.parent` is a `PropertyAssignment` whose `initializer === outer`, `nameText(outer.parent.name) === "run"` and `isRequestLiteral(outer.parent.parent)`.
7. `propertiesOf(receiver, keys)`: `const type = checker.getApparentType(checker.getNonNullableType(checker.getTypeAtLocation(receiver)))`; for each key return `checker.getPropertyOfType(type, key)` when defined.
8. `isAssignmentPattern(literal)` (finding 1): skip `ParenthesizedExpression` parents; true when the parent is a `BinaryExpression` with `EqualsToken` whose `left` is the node, or a `ForOfStatement` / `ForInStatement` whose `initializer` is the node; when the parent is a `PropertyAssignment` inside an `ObjectLiteralExpression`, or an `ArrayLiteralExpression`, recurse on that outer literal; otherwise false.
9. `usedSymbols(node)` replaces the `nameNode` code:
   - `PropertyAccessExpression`: `[checker.getSymbolAtLocation(node.name)]`.
   - `ElementAccessExpression` (finding 1): `propertiesOf(node.expression, literalKeys(node.argumentExpression))`.
   - `BindingElement` whose parent is an `ObjectBindingPattern`: with `name = node.propertyName ?? node.name`, a `ComputedPropertyName` gives `propertiesOf(node.parent, literalKeys(name.expression))`; anything else gives `[checker.getSymbolAtLocation(name)]`.
   - `ShorthandPropertyAssignment` or `PropertyAssignment` whose parent literal passes `isAssignmentPattern` and whose `name` is an `Identifier` (finding 1): `[checker.getPropertySymbolOfDestructuringAssignment(node.name)]`.
   - Anything else: `[]`.
     A node is a use of method `m` when any symbol's `declarations` contains a state member declaration.
10. Imports (finding 4): scan every source file under `apps/desktop/src/`, including `app/actions/`. In the node visitor, the module specifier is `node.moduleSpecifier` for an `ImportDeclaration` or `ExportDeclaration`, `node.arguments[0]` for a `CallExpression` whose `expression.kind` is `SyntaxKind.ImportKeyword`, and `node.argument.literal` for an `ImportTypeNode` with a `LiteralTypeNode` argument. When it is string-literal-like and `checker.getSymbolAtLocation(specifier)` is undefined, throw the existing "does not resolve" error. Only the use check (step 9 and the exemptions) skips files under `app/actions/`. This also resolves `import("shiki/wasm")` and the CSS imports, which the real renderer has (checked: no throw).

Self-test (extend `a call outside the action helper fails the check`): append these exact lines to `SAMPLE`. The four marked lines must be reported; the two legal lines must not:

```ts
const method = "archive";
export const BAD_key = () => api[method]("k"); // BAD
let assigned: PiDesktopApi["archive"];
({ archive: assigned } = api); // BAD
let archive: PiDesktopApi["archive"];
({ archive } = api); // BAD
{
  interface StateActionRequest {
    run: () => unknown;
  }
  const fake: StateActionRequest = { run: () => api.archive("f") };
  void fake;
} // BAD
export const okQuoted = () => runStateAction({ key: "k", label: "l", run: () => api.archive("q") });
export const okParen = () => runStateAction({ key: "k", label: "l", run: () => api.archive("p") });
export { assigned, archive };
```

Checked with `/tmp/t204r1/probe2.mjs`: these lines type-check with no diagnostics, and `fixed.mjs` reports exactly the four marked lines.
Then keep the `import "./missing"` throw check, and add two more fixture runs that must throw `/does not resolve/`: one with `export const lazy = () => import("./missing");` in a feature file, and one with `import "./missing";` in `apps/desktop/src/app/actions/broken.ts`. Write the test changes first and see them fail on the current guard.

### Finding 5: ordinary replies lose the flag

Checked: `window-owner.ts` `stateForWindow` calls `stateOwner.getStateForView(view)`, and `register-desktop-ipc.ts` calls `getStateForView` without a viewer at lines 381 (state request), 1063 and 1096. `pickComposerAttachments` answers a canceled dialog with `windows.stateForWindow(window)`. So that reply has no flag, and the helper applies it. True.

Fix: make the viewer a required argument, so the compiler finds every projection.

- `app-store.ts`: `projectStateForView(view, viewerRendererId: number | undefined, state = this.state, previousView?)` (the viewer moves to the second place), and `getStateForView(view, viewerRendererId: number | undefined)`, which passes it on. `applyView` passes `undefined` (it sets the store's own state).
- `window-owner.ts`: the same two signatures in `WindowStateOwner`. `resolveView` passes `undefined`. `projectState` passes `this.rendererIdFor(webContentsId)` (finding 6). `stateForWindow` passes `this.rendererIdFor(window.webContents.id)`.
- `register-desktop-ipc.ts`: lines 381 and 1096 pass `windows.rendererId(event.sender)`; line 1063 passes `windows.rendererId(window.webContents)`.
- `tests/unit/window-owner-pushes.spec.ts`: update its fake state owner to the new signatures.

Test: extend `composer-error-owner.spec.ts` `a failed send shows its error once, under the composer`, right after the first exact-once check: `await slowMainIpc(harness, { channels: [desktopIpc.pickComposerAttachments] })` (counts only), `await stubNextOpenDialogResult(harness, { canceled: true, filePaths: [] })`, click the button named "Attach files", `await waitForMainIpcReplies(harness, desktopIpc.pickComposerAttachments, 1)`, `await waitForRendererToApplyReplies(window)`, then expect `inline` to contain the error, `window.getByText(nameError)` count 1 and `banner` count 0. It fails before the fix (the reviewer's probe: 1/1).

### Finding 6: a reload keeps the old owner

Checked: ownership is stored as `event.sender.id` (`register-desktop-ipc.ts` `run`), and `projectState` compares it with the same `webContentsId`. A reload keeps the id, so the first push after a reload hides the banner, though the new page has no inline alert. A request from the old page that records its error after the reload also gets the flag. True.

Fix: the owner is the page, not the webContents.

- `window-owner.ts`: `private nextRendererId = 1;` and `private readonly rendererIds = new Map<number, number>();`. `rendererIdFor(webContentsId: number): number` returns the map entry, and when there is none it allocates `this.nextRendererId++`, stores it and returns it. `rendererId(contents: WebContents): number` returns `this.rendererIdFor(contents.id)`. In `attachStatePublisher`, add `window.webContents.on("did-start-navigation", (_event, _url, isInPlace, isMainFrame) => { if (isMainFrame && !isInPlace) this.rendererIds.delete(webContentsId); })` (same event form as `register-desktop-ipc.ts` line 289), and delete the entry in the existing `render-process-gone` handler too. The next lookup allocates a new id.
- `register-desktop-ipc.ts`: `run`, `immediate` and the `pickWorkspace` handler pass `windows.rendererId(event.sender)` to `withActionErrorScope` instead of `event.sender.id`. A request keeps the id it started with, so a late error of the old page does not match the new page.
- Rename `ownerWindowId` to `ownerRendererId` in `action-error-scope.ts` and `session-state-map.ts` (`SessionError`), and `viewerWindowId` to `viewerRendererId` in `app-store.ts`. The values stay numbers, so the unit test of scenario "An error belongs to the window whose open request recorded it" keeps passing unchanged.

Test: new test `after a reload the banner shows the error the old page owned` in `composer-error-owner.spec.ts`. Launch as the first test, create thread "Owner", send `/name`, wait for `inline` to contain the error and `banner` count 0. `await reloadDesktopRenderer(window)`, wait for `.chat-header__title` "Owner", expect `banner` to contain the error and `inline` count 0. Then cause a push that keeps the error: `emitTestSessionEvent` a `sessionUpdated` event for the selected thread with `title: "Owner renamed"`, `status: "idle"` (a draft save would clear the error, `app-store.ts` `clearConversationError`). Wait for the header title "Owner renamed", `waitForRendererToApplyReplies(window)`, then expect `banner` still to contain the error. It fails before the fix (the banner disappears).

### Finding 7: refuted

The claim is that an older drag's patch can override a newer drag's answer, when the newer answer arrives first. In the app, that order cannot happen. Both reorder channels use `run` (`register-desktop-ipc.ts`, `reorderWorkspaces` and `reorderPinnedSessions`), which goes through `windows.runStateAction` -> `enqueueAction` -> `SerializedActionQueue` (`window-owner.ts` lines 291 and 535). Main runs the second reorder only after the first has resolved, so it answers the first one first, over one ordered IPC pipe. When the first answer lands, its patch is removed; the newer patch then sits on top and shows the newer order. The probe needed `holdReply`, a test hook that holds an answer after main finished the work; nothing in the app does that. No change.

### Finding 8: approval feedback disappears with the cards

Checked: `app-store.ts` `respondToHostUiRequest` calls `removePendingExtensionDialog` (which emits) before it awaits the driver. So the cards leave `approvals` while the approval is pending, `workflow-designs` unmounts, and the status and any later error have nowhere to show. The scenario's `failWith` rejects before main's handler runs, so it never removes the cards. True.

Fix in `workflow-board.tsx` `WorkflowBoard`:

- `const approvalKey = (a: DesignApproval) => hostUiResponseKey(a.lead.workspaceId, a.lead.sessionId, a.requestId);`
- `const [submitted, setSubmitted] = useState<readonly DesignApproval[]>([]);`
- `const approvalStatuses = useActionStatuses([...new Set([...approvals, ...submitted].map(approvalKey))]);` (it returns only pending and failed statuses, so settled keys drop out by themselves).
- The button's `onClick`: `setSubmitted(approvals); onApproveDesigns(approvals);`.
- Render `workflow-designs` when `approvals.length > 0 || approvalStatuses.length > 0`. Inside: the heading always; the design list and the button only when `approvals.length > 0`; `ActionPendingIndicator` and `ActionErrorAlert` always.
- No change to `WorkflowPane` or main.

Test: change `epic-workflow.spec.ts` `held design approvals show progress at once and a failure shows under the button` to the reworded scenario. First the failure: hold with `failWith: "forced approval failure"`, click, check busy button and "Approving..." status with 0 replies, release, check the alert and that A and B are still listed. Then the held success: `slowMainIpc(harness, { channels: [desktopIpc.respondToHostUiRequest], holdReply: true })` (the same call replaces the earlier setting), click "Approve 2 designs", `waitForMainIpcCalls(harness, desktopIpc.respondToHostUiRequest, 4)` (2 from the failure, 2 now), poll until the two design leads have no pending dialogs in `getDesktopState` (the `dialogs` helper of `one click approves every listed design and nothing else`), then expect `readMainIpcReplies(...)` to be 2 and `workflow-designs` to show a status named "Approving...". Then `releaseMainIpc`, and expect `workflow-designs` to have count 0. The held part fails before the fix (the reviewer's probe).

### Finding 9: the project reorder success check

Checked: in `sidebar-ordering.spec.ts` the rows are checked right after release, while the optimistic patch still holds them. A snap-back when the answer applies would not fail, because the next drag starts from whatever order shows. True.

Fix (test only): after `releaseMainIpc`, first wait for the "Saving order..." status count 0 and for `workspaceOrder[0]` to be the moved id, then `await waitForRendererToApplyReplies(window)`, then check the rows `[bottom, top]`. Remove the earlier row check right after release.

### Finding 10: walkthrough steps must reach main

Checked: `beforeMainAnswers` and `switchTo` in `slow-main-walkthrough.spec.ts` only compare reply counts. A step that never calls main also keeps the count. True.

Fix (test, and the requirement's definition): in both helpers, read `const callsBefore = await readMainIpcCalls(harness, channel)` next to `before`. After the reaction checks, `await waitForMainIpcCalls(harness, channel, callsBefore + 1)`, and only then assert the reply count is still `before`. The hook counts a call when it arrives, before its 2 s delay, so the call shows well before its answer. The requirement now says "before main answers" includes that main received the call (spec change below).

### Finding 11: the two-window test does not rule out text matching

Checked: hiding a banner whose text equals a visible inline alert in the same window gives the same final output in both windows. True.

Fix: change `multi-window.spec.ts` `a send error shows inline in the sending window and in the banner of another window on the same thread` to the reworded scenario:

- Before the send, in the first window record the pushed error: `firstWindow.evaluate` registers `piApp.onStateChanged((push) => { const set = push.kind === "full" ? push.state : push.delta.set; if (set?.lastError !== undefined) globalThis.__pushedLastError = set.lastError; })`.
- `await slowMainIpc(harness, { channels: [desktopIpc.submitComposer], holdReply: true })`, fill `/name`, click Send, `waitForMainIpcCalls(..., 1)`.
- Expect the second window's banner to contain the message. Poll the first window until `__pushedLastError` is the message, then two animation frames (`waitForRendererToApplyReplies(firstWindow)`).
- Expect in the first window: banner count 0, `composer-action-errors` count 0, and a status named `/^Sending/` in `.composer__actions` (the answer is still held). With text matching there is no inline alert yet, so its banner would show.
- `releaseMainIpc`; then the first window's `composer-action-errors` contains the message and its banner count is 0; the second window's banner contains it and it has no `composer-action-errors`.

### Finding 12: the fork test clicks before the timeline settles

Checked: the new fork test hovers and clicks inside the transcript right after `selectSession`, with no `waitForTimelineLayout`, which `apps/desktop/tests/AGENTS.md` requires. True.

Fix (test only): add `await waitForTimelineLayout(window)` after the transcript contains "Third fork question" and before the hover, and import it.

## Review fix round 2

Second review at `bc41733f`. Probes ran in `/tmp/t204r2`. `probe.mjs` runs 21 fixture cases (each checked to have zero TypeScript diagnostics) against a guard module. `current.mjs` is the committed guard, and `fixed2.mjs` is the reworked guard below. All four findings are accepted.

### Findings 1, 2, 3: one rule for the whole class of names

Checked: on `current.mjs` the probe misses `api[cond ? "getState" : "archive"]()` (finding 1), `({ "archive": out } = api)` and `({ [key]: out } = api)` (finding 2), and `import(missing)` with `const missing = "./missing"` (finding 3). It also misses four cases nobody reported, from the same root cause: a `keyof PiDesktopApi` key, a quoted key in a declaration (`const { "archive": b } = api`), and shorthand destructuring in a declaration or a parameter (`({ archive }: PiDesktopApi) => archive()`). For a shorthand binding, `getSymbolAtLocation` returns the local variable, not the property.

The cause is that each syntax form found its property its own way, and each way had gaps. The new rule resolves every form the same way: take the type the name is read from, take every key the name can be, and look each key up on that type. The rule and the boundary:

- **Where a name is read from.** For a property access or element access: the type of the object expression. For a declaration or parameter pattern `{ ... }`: `checker.getTypeAtLocation(pattern)`. For an assignment pattern `{ ... } = x` (also nested, and in `for ... of`): `checker.getTypeOfAssignmentPattern(literal)`. A rest element (`...rest`) is not a use; the rest value is checked where it is used (probe: `rest.archive()` and `{ ...api }.archive()` are reported).
- **Which keys.** An identifier, string, number or template name gives its text. A computed name or element-access argument gives every member of its type's union. When any member is not a string or number literal, the key is unresolved, and it counts as every property of the type.
- **Which methods.** Look up each key with `getPropertyOfType` on the apparent, non-null type. Collect every state method among the found properties' declarations. Drop the exempt ones (`getState`; `updateComposerDraft` in `use-composer-draft-sync.ts`). Report the use when any method is left, naming all of them (sorted, joined with `|`) unless it is in run position. This settles finding 1: an exempt member can no longer hide another member.
- **Dynamic imports.** A dynamic `import()` whose argument is not a string literal stops the guard with `"<file>:<line>: a dynamic import needs a string literal, so the guard can resolve it"`. A string literal is then resolved as before. `import x = require("...")` is resolved too. The guard no longer tries to evaluate expressions; it refuses what it cannot resolve. The real renderer has one dynamic import, `import("shiki/wasm")`, which is a literal.
- **Boundary (stated in the requirement).** The guard sees uses typed against the API. Values typed `any` (the typed lint rules `no-unsafe-*` already refuse them in `pnpm check`), receivers typed as a type parameter without the API's members, and reflection (`Reflect.get`, `Object.values`) are outside it.

Fix: replace the name-resolution code of `scripts/check-action-helper.mjs` with `fixed2.mjs`'s version:

1. `literalKeys(expression)`: the parts of `checker.getTypeAtLocation(expression)` (its union members, or itself). When every part is a string or number literal, return their values as strings. Otherwise return `undefined`.
2. `nameKeys(name)`: `[name.text]` for an `Identifier`, `StringLiteral`, `NumericLiteral` or `NoSubstitutionTemplateLiteral`; `literalKeys(name.expression)` for a `ComputedPropertyName`; `[]` otherwise. `nameText(name)` (used for `run`) returns the key when `nameKeys` gives exactly one.
3. `stateMethodsNamed(type, keys)`: `target = checker.getApparentType(checker.getNonNullableType(type))`. The properties are `checker.getPropertiesOfType(target)` when `keys` is `undefined`, otherwise `getPropertyOfType(target, key)` for each key. Return the state method names of all their declarations.
4. `usedMethods(node)`:
   - `PropertyAccessExpression` (not a private name): `stateMethodsNamed(type of node.expression, [node.name.text])`.
   - `ElementAccessExpression`: `stateMethodsNamed(type of node.expression, literalKeys(node.argumentExpression))`.
   - `BindingElement` in an `ObjectBindingPattern`, without `...`: `stateMethodsNamed(checker.getTypeAtLocation(node.parent), nameKeys(node.propertyName ?? node.name))`.
   - `ShorthandPropertyAssignment` or `PropertyAssignment` whose parent literal passes `isAssignmentPattern`: `stateMethodsNamed(checker.getTypeOfAssignmentPattern(node.parent), nameKeys(node.name))`.
   - Anything else: `[]`.
5. In the visitor: remove the exempt names from `usedMethods(node)`, dedupe and sort. Report `"<file>:<line>: <names joined by |>"` when any name is left and `!inRunPosition(node)`.
6. Before the specifier check, a dynamic `import()` with a missing or non-string-literal argument throws the message above. Add `ImportEqualsDeclaration` with an `ExternalModuleReference` to the specifier sources.
7. Remove `propertiesOf` and `usedSymbols`; they are replaced.

Result: `node /tmp/t204r2/probe.mjs /tmp/t204r2/fixed2.mjs` passes all 21 cases (15 reported uses, 4 legal forms with no report, 2 throws). The existing three self-tests pass with it, and the real renderer reports nothing.

Self-test: append these exact lines to `SAMPLE` in `scripts/check-action-helper.test.mjs`. Each must be reported as `: archive`:

```ts
const unionKey = Math.random() > 0.5 ? "getState" : "archive";
export const BAD_union = () => api[unionKey]("u"); // BAD
let quoted: PiDesktopApi["archive"];
({ archive: quoted } = api); // BAD
const computedKey = "archive";
let computed: PiDesktopApi["archive"];
({ [computedKey]: computed } = api); // BAD
export const BAD_param = ({ archive }: PiDesktopApi) => archive("s"); // BAD
const { archive: quotedBinding } = api; // BAD
export { quoted, computed, quotedBinding };
```

Then add a fixture run with `const lazyPath = "./sample"; export const lazy = () => import(lazyPath);` in `apps/desktop/src/features/lazy.ts` that must throw `/needs a string literal/`. The path resolves; the rule refuses the form. Checked with `/tmp/t204r2/samples.mjs`: these lines have no diagnostics, `fixed2.mjs` reports exactly them, and the lazy file throws.

### Finding 4: approval feedback after the board is shown again

Checked: `submitted` is `useState` in `WorkflowBoard`. A thread switch unmounts the board. When it mounts again, the removed cards are not in `approvals`, so their keys are not watched and the panel does not render. The tracker (`desktopActionTracker` in `use-desktop-actions.ts`) is module state and still holds the pending and failed statuses. It also already stores an `origin` on them (`tracker.begin(key, label, { origin })`, used by `runAction`). So the tracker is the right home, and the board needs no state of its own.

Fix:

- `apps/desktop/src/app/actions/use-desktop-actions.ts`: add `readonly origin?: string;` to `StateActionRequest`, with the same comment as `runAction`'s `origin`. In `createStateActionRunner`, call `tracker.begin(key, label, { replacePending, origin })`.
- `apps/desktop/src/app/actions/action-keys.ts`: `export const DESIGN_APPROVAL_ORIGIN = "design-approval";`.
- `workflow-board.tsx` `WorkflowPane`: add `origin: DESIGN_APPROVAL_ORIGIN` to each approval request.
- `workflow-board.tsx` `WorkflowBoard`: delete `submitted` and `setSubmitted`, and make the button's `onClick` call only `onApproveDesigns(approvals)`. Then:
  - `const listedKeys = new Set(approvals.map(approvalKey));`
  - `const leadPrefixes = workflow.nodes.flatMap((node) => node.lead ? [hostUiResponseKey(node.lead.workspaceId, node.lead.sessionId, "")] : []);`
  - `const activeKeys = useActiveActionKeys();`
  - `const watchedKeys = [...new Set([...listedKeys, ...[...activeKeys].filter((key) => leadPrefixes.some((prefix) => key.startsWith(prefix)))])];`
  - `const approvalStatuses = useActionStatuses(watchedKeys).filter((status) => status.phase !== "idle" && (listedKeys.has(status.key) || status.origin === DESIGN_APPROVAL_ORIGIN));`
  - The `origin` filter keeps answers to a lead's other cards, started from the lead's own thread, out of this panel. The render conditions of round 1 stay as they are.

Test: in `epic-workflow.spec.ts` `held design approvals show progress at once and a failure shows under the button`, in the held-answer part, after the "Approving..." check: click the board row of `TASK-1.4` (the file's `row(window, taskId)` helper opens that lead's thread), wait for its header, click the "Epic workflow" session row as the test does at its start, wait for the board, then expect `readMainIpcReplies` still 2 and `workflow-designs` to show a status named "Approving...". Then release as before. This step fails before the fix (the reviewer's probe).
