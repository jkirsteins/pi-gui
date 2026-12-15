## Context

Written against `jk` at 54cfc603. The specs state behaviour. Paths and names appear here and in `tasks.md`.

The user's renderer died of a V8 out-of-memory error after about 28 hours. The macOS report is `~/Library/Logs/DiagnosticReports/pi-gui Helper (Renderer)-2026-12-15-003430.ips`. A helper reproduced it on a sandboxed copy of the user's data. Its scripts, logs and heap snapshot summaries are in `/tmp/pigui-mem`.

- **Replies carry the whole state.** 73 IPC methods return `DesktopAppState` (`contracts/ipc.ts`). For the user's data a reply is about 107 MB.
  - `runtimeByWorkspace` is about 70 MB. It holds one `RuntimeSnapshot` (`packages/session-driver/src/runtime-types.ts`) per workspace with a loaded runtime, 214 for the user. Each one repeats the same model list (1,682 models), providers and extensions. Main builds it in `serializeEffectiveRuntimeState` in `electron/application/app-store.ts`. Every write of `state.runtimeByWorkspace` goes through that method, directly or through `serializeRuntimeStateForCurrentWorkspaces`.
  - `orchestrationChildren` is about 37 MB, mostly evidence text. `stateForPush` in `electron/windows/window-owner.ts` drops it from pushes. Replies keep it: `finishStateAction`, `projectAndRemember` and `stateForWindow` in `window-owner.ts`, and the `stateRequest` handler in `electron/ipc/register-desktop-ipc.ts`, which calls `owners.state.getStateForView` directly. The renderer never reads `orchestrationChildren`. It draws child threads from `childThreadLinks`.
- **The renderer keeps old states alive.** Each reply becomes a new state graph in the window (`src/app/actions/use-desktop-actions.ts`, `src/app/desktop-app-state.ts`). Memoized callbacks keep old render scopes alive through V8's shared closure contexts. Each old scope holds its own state. The helper's retainer path: the composer textarea props (`handleComposerKeyDown`, `onChange`, `onSetModel`) -> `focusComposer` (`App.tsx`, new every render) -> App render scope -> `snapshot` -> `newThread.mentionMenu.handleMentionKeyDown` (memoized) -> `onEnableExtension` -> `slashMenu.resetSlashUi` -> `openSettings` (`App.tsx`, new every render) -> `appActions.setSessionModel` (memoized) -> an older `focusComposer` -> and so on. The module-level `overlayCache` in `desktop-app-state.ts` also holds a state.
- **A crash leaves the window blank.** The `render-process-gone` handler in `attachStatePublisher` (`window-owner.ts`) only stops publishing and waits for a `did-finish-load` that never comes.

## Goals / Non-Goals

Goals: a reply for the user's data shape of a few MB, no state copies that pile up in the window, and a window that comes back after a crash.

Non-goals: replies that carry a revision or a change instead of the full state, main-process memory, and the runtime process per opened thread.

## Decisions

### A. No child records to a window

- Rename `stateForPush` in `window-owner.ts` to `withoutChildRecords` and export it. Keep its body.
- `WindowOwner.projectState` returns `withoutChildRecords(...)` of its result. `finishStateAction`, `projectAndRemember` and `pushState` all build window states through `projectState`, so action replies, unscoped and immediate replies, and pushes are all covered. Remove the now redundant `stateForPush` calls in `pushState` and `runImmediateStateAction`.
- `WindowOwner.stateForWindow` returns `withoutChildRecords(...)` of both of its branches, including the `getState()` fallback.
- The `stateRequest` handler in `register-desktop-ipc.ts` becomes `windows.stateForWindow(windows.windowForSender(event.sender))`. `windowForSender` throws for a sender that is not a pi-gui window, as `viewForSender` did. `stateForWindow` already calls `getStateForView` with the same view and renderer id.
- Nothing in main reads child records from a window state, so no main path changes behaviour. `getStateForView`, `snapshot()` and `getState()` of the store keep the children for main's own use.
- Spike 2 lists the other IPC handlers. None of them returns `DesktopAppState` outside the window owner.

### B. Shared runtime parts

The renderer reads only one or two workspace runtimes at a time. But the workspace it shows is renderer-local state (the New thread picker, Settings, Skills and Extensions each have their own workspace). Sending "only the shown runtimes" needs new IPC and shows a loading state while a picker changes workspace. A new contract type, such as one catalog plus small per-workspace parts, needs changes at every read site and in the delta code.

Sharing needs neither. V8's structured clone, which Electron IPC uses, writes an object it has already written as a back reference. The receiver gets one shared object (spike 4). So main makes equal parts the same object, and the window gets one copy with no type change and no renderer change.

- New module `apps/desktop/electron/application/runtime-sharing.ts`, exporting `shareEqualRuntimeParts(runtimes: Record<string, RuntimeSnapshot>): Record<string, RuntimeSnapshot>`. Import `RuntimeSnapshot` from `@pi-gui/session-driver/runtime-types`, as `app-store.ts` does.
- Content key: `createHash("sha1").update(JSON.stringify(value)).digest("base64")` from `node:crypto`. A module-level `WeakMap<object, string>` caches the key per object, so each list or record object is hashed once in its life. The cache holds 28-character keys, not the JSON.
- Per call, two local maps: `records: Map<string, object>` and `lists: Map<string, readonly object[]>`. A generic `shareList<T extends object>(list: readonly T[]): readonly T[]`:
  - Return the stored list when `lists` has the list's key.
  - Otherwise map each record to the stored record with the same key, storing the record when its key is new. Keep the input list object when every mapped record is the input's own record. Otherwise use the mapped array. Store the result under the list's key and return it.
- Each runtime becomes `{ ...runtime, models: shareList(runtime.models), providers: shareList(runtime.providers), skills: shareList(runtime.skills), extensions: shareList(runtime.extensions) }`. `workspace` and `settings` stay as they are. They differ per workspace or are tiny.
- `serializeEffectiveRuntimeState` in `app-store.ts` ends with `return shareEqualRuntimeParts(runtimeByWorkspace);`. Every write of `state.runtimeByWorkspace` passes through it. Main's own state then also holds one copy. The state copies that `copyStateSharingChildren` makes keep the sharing too, since `structuredClone` keeps it (spike 3).
- The maps are local to one call, so nothing outlives the call except the key cache. A list only matches lists and records only match records of equal JSON. Different key order means no sharing, never wrong sharing.
- Nothing mutates runtime lists in place: a search for `sort`, `reverse`, `splice` and `push` on `models`, `skills`, `providers` and `extensions` in `src`, `electron`, `contracts` and both driver packages found nothing. Shared objects are therefore safe.
- The state delta compares runtime entries by identity (`electron/windows/state-delta.ts`). Each refresh already makes new entry objects today, and still does. A change that carries many entries shares their lists inside the one message, so it stays small.
- Cost: 129 ms for the first sharing of the user's 214 runtimes, 1 ms after that (spike 3). The first cost comes only when every runtime was refreshed, which already takes seconds of runtime work.

### C. The window frees old states

- New hook `apps/desktop/src/lib/use-stable-callback.ts`:

  ```ts
  export function useStableCallback<Args extends unknown[], Result>(
    fn: (...args: Args) => Result,
  ): (...args: Args) => Result {
    const latest = useRef(fn);
    latest.current = fn;
    const [stable] = useState(() => callLatest(latest));
    return stable;
  }

  // Built outside the hook so the stable function's closure holds only the ref.
  function callLatest<Args extends unknown[], Result>(latest: {
    readonly current: (...args: Args) => Result;
  }): (...args: Args) => Result {
    return (...args) => latest.current(...args);
  }
  ```

  The returned function has one identity for the component's life. It holds only the ref, so it pins no render scope. Writing the ref during render matches the existing practice in `App.tsx` (`selectedSessionKeyRef.current = selectedSessionKey`).

- Known links, each wrapped with `useStableCallback`:
  - `focusComposer` and `openSettings` in `App.tsx`.
  - `resetSlashUi` in `use-slash-menu.tsx`.
- `use-app-actions.ts` and `use-mention-menu.tsx` do not change. Their memoized callbacks (`setSessionModel`, `handleMentionKeyDown` and others) keep their `useCallback`. The stable `focusComposer`, `openSettings` and `resetSlashUi` they now reach remove their link to an old App scope.
- `overlayCache` in `desktop-app-state.ts` becomes `const overlayCache = new WeakMap<readonly OptimisticEntry[], { readonly live: DesktopAppState; readonly result: DesktopAppState }>()`, keyed by `model.optimistic`. `overlaidSnapshot` uses the entry only when `entry.live === live`. A replaced optimistic list drops its entry with it.
- These links come from the helper's heap snapshot of the user's data. The test fixture can show further links. The implementer runs the retention test. While it fails, the implementer saves a heap snapshot at switch 30 from a scratch copy of the test, outside the worktree, and prints the retainers with `EDGE_NAMES=runtimeByWorkspace node --max-old-space-size=8000 /tmp/pigui-mem/analyze.mjs <snapshot> 0`. Each retainer path ends at a function that is new every render and is held by a memoized callback, an effect or a DOM prop. That function gets `useStableCallback`, and the test runs again. Nothing else changes: no new memoization, no change to what renders when.
- Result in build: the known links and the `WeakMap` overlay cache were enough. The retention test counted 5 live states after switch 5 and 5 after switch 30, so no further function was wrapped.
- The retention check counts objects with a `runtimeByWorkspace` property in a heap snapshot after forced GC. Every full state and every spread copy of one has that property. Fields with small-integer values, such as `revision`, have no edge in a heap snapshot, so they cannot serve as the marker (spike 5).

### D. Crash recovery

- New module `apps/desktop/electron/windows/renderer-crash-recovery.ts`:
  - `export const MAX_AUTOMATIC_RELOADS = 3;` and `export const AUTOMATIC_RELOAD_PERIOD_MS = 60_000;`.
  - `export const CRASH_PAGE_TEXT = "pi-gui's window crashed several times in a row.";`.
  - `export function isCrashPageUrl(url: string): boolean` returns `url.startsWith("data:")`. The app page is never a `data:` URL.
  - `export function attachRendererCrashRecovery(window: BrowserWindow, loadApp: () => Promise<void>, now: () => number = Date.now): void`. It keeps a list `reloadTimes: number[]` and listens to `window.webContents.on("render-process-gone", (_event, details) => ...)`:
    1. `console.error(\`[window] renderer gone: reason=${details.reason} exitCode=${details.exitCode}\`)`.
    2. Return when `details.reason === "clean-exit"` or `window.isDestroyed()`.
    3. Drop the entries of `reloadTimes` older than `now() - AUTOMATIC_RELOAD_PERIOD_MS`.
    4. When fewer than `MAX_AUTOMATIC_RELOADS` entries remain, push `now()` and call `loadApp()`. Log a rejection with `console.error` and do nothing else.
    5. Otherwise call `showCrashPage()`: `await window.loadURL(crashPageDataUrl())`, then `await window.webContents.executeJavaScript("window.__piReloadRequested", true)`, then clear `reloadTimes` and `await loadApp()`. A rejection (the window closed, or the page crashed again) is logged with `console.error`. A new crash of the crash page runs this handler again and shows the page again.
  - `crashPageDataUrl()` (not exported) builds a `data:text/html;charset=utf-8,` URL in the style of `promptDataUrl` in `main.ts`: `color-scheme: light dark`, the same font, a paragraph with `CRASH_PAGE_TEXT`, and `<button id="pi-crash-reload" type="button">Reload</button>`. A script after the button sets `window.__piReloadRequested = new Promise((resolve) => document.getElementById("pi-crash-reload").addEventListener("click", () => resolve(true)))`.
- `main.ts`, `createWindow`: move the two existing `window.loadURL(...)` branches (dev URL and `appRendererUrl()`) into a local `const loadAppPage = () => window.loadURL(isDev ? (process.env.ELECTRON_RENDERER_URL as string) : appRendererUrl());`. The first load calls it with the existing `.catch` that logs. Then call `attachRendererCrashRecovery(window, loadAppPage)`.
- `window-owner.ts`, `attachStatePublisher`: the `did-finish-load` handler returns early when `isCrashPageUrl(window.webContents.getURL())`, and leaves `recovering` set. The crash page gets no state, and the next app load restarts publishing with a full push.
- The page runs the app's preload, which only registers listeners. It still answers main's draft flush, so closing or quitting from the crash page works.
- Why a page and not a native dialog: it keeps the window useful instead of a blank window with a modal. The `data:` page with a promise that main awaits already exists for the login prompt.
- Spike 6 checked the flow in Electron 37.

## Risks / Trade-offs

- [The retention test fixture differs from the user's data] -> The count grows by 2 per switch on today's code with a 5-thread fixture (spike 5). The mechanism is the same closure chain. Mixed actions other than thread switches are not checked.
- [Sharing depends on JSON key order] -> Equal records from the same pi runtime code have the same key order. A difference only loses sharing.
- [`WeakMap` keys cached per object] -> Keys are computed once per object. A list that changes is a new object with a new key.
- [The crash page uses a `data:` URL] -> `will-navigate` does not fire for `loadURL`, so the navigation guard in `main.ts` does not block it (spike 6 loaded one after a crash).

## Spikes

All spikes ran outside the worktree.

1. **The real shape.** The helper's sandboxed copy of the packaged app (`/tmp/pigui-mem/launch.sh`, Dec 13 build) with the user's data. After `refresh-runtime` calls, the state request reply was 112.2 MB: `runtimeByWorkspace` 73.5 MB with 214 entries, `orchestrationChildren` 37.6 MB, `workspaces` 0.63 MB, `childThreadLinks` 0.27 MB, every other key under 0.2 MB. Across the 214 runtimes: 1 distinct model list (359,948 records, 1,682 distinct), 1 provider list, 1 extension list, 201 distinct skill lists (4,038 records, 1,796 distinct). Scope mode: app-global. Dump: `/tmp/pigui-mem/state-dump.v8`. The copy was stopped afterwards.
2. **IPC handlers outside the window owner.** A scan of `register-desktop-ipc.ts` for handlers that call none of `run`, `immediate`, `runCatchingLimits`, `windows.run*`, `windows.stateForWindow` or `withActionErrorScope` found 50 handlers. Only `stateRequest` returns `DesktopAppState`. The other IPC files (`main-frame-ipc.ts` and its users) do not mention `DesktopAppState`.
3. **Sharing on the real data** (`/tmp/designer-spike/share.mjs`). `runtimeByWorkspace` went from 73.5 MB to 2.09 MB, the whole reply without children to 3.21 MB. Sharing lists only gave 3.18 MB, so record sharing matters for the per-worktree skill lists. First run 129 ms, second run 1.0 ms. `v8.deserialize(v8.serialize(...))` kept the shared list as one object. `structuredClone` of the shared runtimes took 8 ms and kept the sharing. Of today's runtimes it took 503 ms.
4. **Sharing through Electron IPC** (`/tmp/designer-spike/ipc`, Electron 37.10.3 from the primary checkout, `contextIsolation`, `sandbox` and a `contextBridge` preload like the app's). A shared array in an `ipcRenderer.invoke` reply and in a `webContents.send` push arrived as one object in the page: `ws0.models === ws1.models` was true for both. The app's preload passes state through without copying (`preload.ts`, `getState`, `selectSession`, the state-changed listener).
5. **The retention check fails on today's code** (throwaway spec in a `git clone` of 54cfc603 at `/tmp/designer-spike/repo`, real Electron build, core lane settings). 5 threads, 30 switches by sidebar click, forced GC and a heap snapshot over CDP. Objects with a `runtimeByWorkspace` property: 4 at start, 15 after switch 5, 35 after switch 15, 65 after switch 30, in each of 2 runs (`--repeat-each=2`). A first run counted 67 with an offline script. Heap use grew only 12.8 -> 15.1 MB, so a byte limit would not catch this with a small fixture, and the object count does. The first marker tried, `composerDraftSyncNonce`, has no edges because its value is a small integer. With 6 threads the 6th row hides under "Show more", so the fixture uses 5.
6. **Crash recovery flow** (`/tmp/designer-spike/crash`, Electron 37.10.3). `forcefullyCrashRenderer()` gave `render-process-gone` with `reason: "killed"`, `exitCode: 2`, and `isCrashed()` true. The helper's out-of-memory crash gave `reason: "crashed"`, `exitCode: 5`. `loadURL(appUrl)` from the handler brought the page back 3 times. The 4th crash loaded a `data:` page. `executeJavaScript("window.__reload", true)` resolved after a button click, and `loadURL(appUrl)` then showed the app again.
7. **The payload check fails on today's code** (throwaway spec in the same clone). 6 workspaces, 20 seeded child records with 500 KB evidence each (as in `ui-state-persistence.spec.ts`; evidence needs `childThreadId`, `kind`, `source`, `status`, `title` and `createdAt`), runtimes loaded with `loadWorkspaceRuntime`, every IPC handler and `webContents.send` wrapped. Each `pi-gui:state-request` and `pi-gui:select-session` reply held 20 child records and was 10.4 to 12.0 MB. The page's runtimes did not share their model list (1,666 models each). In the test's main process `process.mainModule` is undefined; `process.getBuiltinModule("v8")` works.
8. **Synthetic sharing fixture** (`/tmp/designer-spike/synth.mjs`). 200 runtimes x 1,700 models, 40 providers, 10 extensions, 15 equal and 5 per-workspace skills: 48.1 MB before, 0.95 MB after, 106 ms.

## Review bar

The checks prove:

- no action reply, state request reply or state push that the exercised actions send to a window holds child records, and each is under 1 MB with 10 loaded runtimes and 10 MB of child evidence (`select-session`, `state-request`, and the pushes they cause);
- the window's state shares one model list across workspaces, so main's sharing survives IPC;
- `shareEqualRuntimeParts` keeps content equal and makes a 200 x 1,700 runtime set under 2 MB;
- 30 thread switches keep no more app states alive than 5 do;
- a crashed window reloads by itself, shows its thread again, and main logs the reason and exit code;
- a 4th crash within a minute shows the error page instead of a 4th reload, and Reload brings the app back;
- the first push after a crash reload is a full one.

They leave out, as accepted risks:

- each of the other 70 state-returning IPC methods; they all reach the window through `finishStateAction` or `projectAndRemember`, which use the same `projectState`;
- app states kept alive by actions other than thread switches, and heap bytes;
- the model pickers, settings, skills and extensions screens with shared runtimes; their data is equal in content and their existing tests cover them;
- per-repo model scope mode with sharing; the unit scenario covers content equality in general;
- a crash during quit, a `clean-exit` reason, and a crash of the error page itself;
- the 60-second period running out (the check crashes 4 times well within it);
- the look of the error page;
- main-process memory.

## Review fix round 1

The fix plan is in `tasks.md`, section "Review fix round 1". This section records the decisions and spikes. Where it differs from "D. Crash recovery" above, this section wins.

- **The click wait belongs to each load of the crash page** (finding 1). `showCrashPage` awaited the click on the document it loaded. View > Reload (`main.ts`, View menu) replaces that document, so the wait was lost and the new page's Reload button did nothing. Now main starts a new wait on every `did-finish-load` whose URL is a crash page. The crash handler only loads the page. A simpler design with no page promise was weighed: a button that navigates to the app URL. A `data:` page cannot navigate the top frame to a `file:` URL, so it does not work in packaged builds.
- **The 60-second limit uses a monotonic clock** (finding 2). The default of `now` is `performance.now()`, not `Date.now`. A change of the system clock no longer moves crashes in or out of the period.
- **The e2e check proves the page stays and the button acts** (finding 3). It waits 5 seconds on the error page and checks that no load came, reloads the page as View > Reload does, and checks that the click causes exactly one app load. This rewords the scenario "A fourth crash within a minute shows the error page, and Reload brings the app back" and adds one sentence to its requirement. The test name and the `Verified by` command stay.
- The clock jump gets a unit regression test, not a scenario.

### Spikes

9. **Menu reload and the stronger check** (APFS clone of the reviewer's mutant folder `/tmp/pi-gui-pr151-mutant.uWnSze` at `/tmp/designer-spike/m1`, with a scratch copy of the R1.3 test). On the reviewer's 3-second mutant the test failed at the hold check: 5 loads, 4 expected. On the PR code (mutant reverted in the bundle) it failed after the click: the header stayed empty. With the R1.1 code patched into the bundle it passed 2 of 2 runs, with loads `app app app data data app`. In the reviewer's plain Electron reproduction (`/tmp/designer-spike/r1`, Electron 37.10.3), the R1.1 code restored the app with and without `--menu-reload`. The wait on the replaced document never settled, so it started no load.
10. **Clock jump** (`/tmp/designer-spike/r1/clock.mjs`). With `Date.now` stubbed to jump 60 s before the 4th crash and no `now` argument: the PR module gave 4 loads and 0 crash pages (exit 1). The module with `performance.now()` gave 3 loads and 1 crash page.

## Review fix round 2

The fix plan is in `tasks.md`, section "Review fix round 2".

- **The reloaded error page gets the same 5-second hold** (finding: the click after View > Reload could not be told apart from an automatic load). The test waits 5 seconds on the reloaded page and checks that no load came, before it clicks. This adds one step to the scenario "A fourth crash within a minute shows the error page, and Reload brings the app back". The test name and the `Verified by` command stay. The product code does not change.
- A hold catches an automatic load that comes within 5 seconds. A later automatic load would still pass the check. That is an accepted risk: no code path in the module starts a load without a click or a crash.

### Spikes

11. **Hold after the reloaded page** (APFS clone of the reviewer's folder `/tmp/pi-gui-pr151-r1-late.of7s4E` at `/tmp/designer-spike/m2`, test edited as in R2.1). On the reviewer's mutant (the reloaded page's button inert, the app loaded 3 s after that page loads) the test failed at the new check: 6 loads, 5 expected. With the bundle's `did-finish-load` handler restored to the PR code (`if (isCrashPageUrl(contents.getURL())) awaitReloadClick();`) it passed 2 of 2 runs.
