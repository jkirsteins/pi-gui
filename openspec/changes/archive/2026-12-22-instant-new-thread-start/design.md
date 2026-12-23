## Context

Today a start waits for the whole setup before anything shows:

- Phone: `apps/ios/Pi/Views/NewThreadSheet.swift` sends `.startThread(...)` and shows a spinner until `core.view.thread != nil`. The Rust core opens the thread only when the `command_result` with a `thread` arrives (`crates/pi-remote-core/src/app.rs`, `open_thread`). On the desktop, `handlePhoneStart` in `apps/desktop/electron/remote/phone-start.ts` awaits `host.startThread` and only then answers.
- Desktop: the New thread screen calls `api.startThread`. Main runs it as a window state action (`run(event, ...)` in `register-desktop-ipc.ts`), so the window's whole action queue waits too.
- Both use `launchThread` in `apps/desktop/electron/workspace/app-store-worktree.ts`: `createThreadSession` (resolve flags, `worktreeManager.createWorktree`, `driver.syncWorkspace`, `buildCreateSessionOptions`, `driver.createSession`, which starts a new runtime utility process), then `publish` (a `refreshState`), then the first message and the auto title.

The user wants the thread to exist and open at once, with the setup shown in it. Backlog task: TASK-281.24.

## Goals / Non-Goals

Goals:

- One shared start path for the desktop New thread screen and the phone that registers the thread first and runs setup in the background.
- Setup steps visible in the thread on desktop and phone, in order, with the time each took on the desktop.
- First message and auto title after setup, as today.
- A failed setup stays visible with its error; the worktree rollback stays.
- A command that prints the time of each step for a Local and a Worktree start.

Non-Goals:

- Window responsiveness during a held start (TASK-281.24 AC #2). It improves as a side effect, because the IPC answers at once, but it is not checked here.
- A spare runtime process (TASK-281.1) and title generation off main (TASK-281.34).
- How worktrees, sessions, models and flags are chosen. The same functions run in the same order.
- The fork thread flow (`forkThread`) and the `start_thread` agent tool (`startWorktreeThread`). They do not use `launchThread`, so they do not change.
- Cancelling a running start. Restoring a failed start's prompt into New thread.
- Any change to the remote protocol crate, the phone's Rust core or the iOS app.

## Decisions

### 1. The thread's id is known before setup

A starting thread has the id the real thread will have: `sessionKey({ workspaceId, sessionId })`. So the sidebar row, the desktop selection and the phone's open thread can follow it without a second id.

- Session id: main makes it with `randomUUID()` from `node:crypto`. `CreateSessionOptions` in `packages/session-driver/src/types.ts` gets `readonly sessionId?: string`. In `SessionSupervisor.createSession` (`packages/pi-sdk-driver/src/session-supervisor.ts`), `SessionManager.create(workspace.path)` becomes `SessionManager.create(workspace.path, undefined, options?.sessionId ? { id: options.sessionId } : undefined)`. Nothing else in the driver changes. pi checks the id format itself.
- Workspace id of a Local start: the root workspace's id.
- Workspace id of a Worktree start: the worktree's canonical path, planned before `git worktree add`. A new helper `planWorktreeOptions(store, rootWorkspace, prompt)` in `app-store-worktree.ts` calls `buildWorktreeOptions` as today, runs `mkdir(dirname(path), { recursive: true })`, and replaces `path` with `join(await realpath(dirname(path)), basename(path))`. That path is passed to `createWorktree` and is the planned workspace id. `createWorktree` already makes the same parent folder, so nothing new is created.
- In the "Loading worktree" step, after `driver.syncWorkspace`, the runner checks `synced.workspace.workspaceId === plannedWorkspaceId` and throws `Error("The worktree's path changed while it was created")` when it differs. The existing rollback then removes the worktree. The spike shows this does not happen; the check keeps a mismatch from leaving the phone on a dead id.

### 2. The start record

In a new file `apps/desktop/contracts/thread-start.ts`:

```ts
export type ThreadStartStepId = "flags" | "worktree" | "load" | "session" | "publish";
export const THREAD_START_STEP_LABELS: Record<ThreadStartStepId, string> = {
  flags: "Checking extension flags",
  worktree: "Creating worktree",
  load: "Loading worktree",
  session: "Starting pi",
  publish: "Opening thread",
};
export interface ThreadStartStep {
  readonly id: ThreadStartStepId;
  readonly state: "running" | "done" | "failed";
  readonly startedAt: string;
  /** Set once the step is done or failed. */
  readonly durationMs?: number;
}
export interface ThreadStartRecord {
  /** sessionKey of the thread it becomes. */
  readonly id: string;
  readonly workspaceId: string;
  readonly sessionId: string;
  /** The project folder it lists under. */
  readonly rootWorkspaceId: string;
  readonly environment: NewThreadEnvironment;
  readonly prompt: string;
  readonly createdAt: string;
  readonly status: "running" | "failed";
  readonly steps: readonly ThreadStartStep[];
  readonly error?: string;
}
/** "<n> ms" below one second, else "<n.n> s". */
export function formatStepDuration(ms: number): string;
```

- `DesktopAppState` gets `readonly threadStarts: readonly ThreadStartRecord[]` (newest first) and `readonly selectedStartId: string`. `createEmptyDesktopAppState` sets `[]` and `""`. Both go through the existing top-level state delta; no delta code changes.
- `AppView` gets `"thread-start"`. `DesktopAppViewState` and the window owner's `WindowViewState` get `selectedStartId`.
- Starts live in memory only. `uiStatePayload` saves the view `"thread-start"` as `"threads"`, as it does for `"run"`. `toAppView` does not learn the new value.
- The title of every starting thread is `NEW_THREAD_PLACEHOLDER_TITLE` ("New thread"), the same title the real thread has until its auto title. Attachments are not in the record; the runner keeps them in memory and sends them with the first message.

### 3. The start runner

In `app-store-worktree.ts`, `launchThread` is replaced by:

```ts
export async function beginThreadStart(
  store: WorkspaceOwnerHost,
  input: StartThreadInput,
): Promise<{ readonly record: ThreadStartRecord; readonly done: Promise<void> }>;
```

- It awaits `store.initialize()`, finds the root workspace (else throws `Error("Unknown workspace: <id>")`), makes the session id, plans the worktree options (Decision 1), builds the record with status `running` and no steps, calls `store.putThreadStart(record)`, and returns. Setup runs in `done`, which never rejects; it logs unexpected errors.
- `createThreadSession` takes two new optional inputs: `sessionId` and `worktreeOptions` (the planned ones), and an optional `step(id, work)` reporter. Without a reporter it runs `work()` directly, so `startWorktreeThread` keeps today's behaviour. Each part runs inside its step: `flags` = `resolveExtensionFlags`; `worktree` = `createWorktree`; `load` = `syncWorkspace` and the id check; `session` = `buildCreateSessionOptions`, `createSession`, `recordWorktree`, `seedSession` and `recordExtensionFlags`. The existing rollback stays where it is.
- `step(id, work)` appends `{ id, state: "running", startedAt }` and calls `store.putThreadStart` with the new record, runs `work`, then sets `state` and `durationMs` (rounded `performance.now()` difference) and puts the record again.
- After the session exists: `setPendingAutoTitle` as today; then step `publish` runs `ensureSessionSubscription(session.ref)` and `refreshState({ refreshWorktrees: environment === "worktree" })`. A failed `publish` fails the start like any other step and keeps the session. Then the first message (`sendMessageToSession` with prompt and attachments, `rollbackOptimisticMessageOnError: false`) and `generateAndApplyAutoTitle`, in the same place relative to the refresh as in `launchThread` today; then `await store.handOverThreadStart(record.id, session.ref)` (errors logged); then `store.removeThreadStart(record.id)`. So the first message goes out while the start is still listed, before any window shows the thread.
- A failure before the session exists: the failed step gets `state: "failed"` and its `durationMs`; the record gets `status: "failed"` and `error` (the error's message) and is put again. Nothing is handed over, removed or sent. The error does not go to `withError`, so no window banner shows it.
- When a start ends, main writes `console.info("[thread-start] " + JSON.stringify({ environment, outcome, totalMs, steps: steps.map((s) => ({ id: s.id, ms: s.durationMs })) }))`. `totalMs` runs from `beginThreadStart` to the end.
- `startThread` (desktop) becomes: `withErrorHandling(async () => { const { record } = await beginThreadStart(store, input); return store.showThreadStart(record.id); })`. `startThreadFromPhone` becomes: `(await beginThreadStart(store, input)).record` turned into its `SessionRef`. Both ignore `done`.
- `WorkspaceOwnerHost` gets `putThreadStart(record)`, `removeThreadStart(id)` and `handOverThreadStart(id, ref): Promise<void>`. In `app-store.ts` the first two replace the entry in `threadStarts` and emit.

### 4. Desktop selection and hand-over

- `showThreadStart(id)`, `selectThreadStart(id)`: set `activeView: "thread-start"`, `selectedStartId: id`, clear `lastError`, emit. `selectThreadStart` throws `Error("Unknown thread start: <id>")` for an unknown id, like `selectScriptRun`.
- `dismissThreadStart(id)`: throws for an unknown id and throws `Error("A thread that is still being set up cannot be dismissed")` for a running one. Otherwise it removes the record, and when the state shows it, sets `activeView: "new-thread"` and `selectedStartId: ""`. Emits.
- New IPC channels `selectThreadStart` and `dismissThreadStart` (`contracts/ipc.ts`, `preload.ts`, `register-desktop-ipc.ts`), each with one string id checked in `request-validation.ts` like the run id, and run with `run(event, ...)`.
- `projectStateForView`: when the view is `"thread-start"` and no start has its `selectedStartId`, it projects `activeView: "new-thread"` and `selectedStartId: ""`. This covers a dismissed start in another window.
- Hand-over: `app-store.ts` gets `setThreadStartHandOver(handOver: (id: string, ref: SessionRef) => Promise<void>)`, called from `main.ts` like `setViewedThreads`. `handOverThreadStart` calls it. In `main.ts`: for each window in a new `windowOwner.windowsShowingThreadStart(id)` (views with `activeView === "thread-start"` and that `selectedStartId`), `await windowOwner.runStateAction(window, () => store.openStartedThread(id, ref))`. Inside the action, `openStartedThread(id, ref)` does nothing unless the window still shows that start and the session is listed. Otherwise it selects the thread as `selectSessionFast` does (`applyFastSessionSelection`, `startSelectedSessionHydration`), with no refresh, because `publish` already listed the session. This is the same pattern `archiveTask` uses to move one window inside its action queue.
- A window that left the starting thread before setup ended does not jump to the real thread. This holds for a phone start too: no window shows it unless the user clicked its row.

### 5. Sidebar

- `SidebarListRow` in `contracts/thread-groups.ts` gets `{ kind: "start"; folderId: string; start: ThreadStartRecord }`, and `sidebarRowKey` gives `start:<id>`. `buildThreadSidebarModel` adds one row per start to its project's folder rows and to the recency bucket of `createdAt`, sorted by `createdAt` like a thread's activity. While a start exists, the model drops the session with the same key, so the start and the real thread never show together and the session cannot be used before its first message.
- The renderer gets `ThreadStartRow` in `apps/desktop/src/features/threads/thread-start-row.tsx`, styled like `ScriptRunRow`: `data-testid="thread-start-row"`, `data-state` (`running` or `failed`), title "New thread", the running spinner or the failed mark of a thread row, class `session-row--active` while the window shows it, and a click that calls `selectThreadStart`. It has no menu, pin or archive.

### 6. The start view

- `App.tsx` renders `ThreadStartSurface` (`apps/desktop/src/features/threads/thread-start-surface.tsx`) when `activeView === "thread-start"`.
- Root `data-testid="thread-start"`. A heading "New thread". The prompt in the user message style. One row per step: `data-testid="thread-start-step"`, `data-step` (the id), `data-state`, the label from `THREAD_START_STEP_LABELS`, a spinner while running, and, once done or failed, `[data-testid="thread-start-step-time"]` with `formatStepDuration(durationMs)`. The rows use the classes of the transcript's tool rows where they fit.
- When `status === "failed"`: an element with `role="alert"` that shows `error`, and a button "Dismiss" that calls `dismissThreadStart`. No composer.

### 7. Phone

No protocol, Rust core or iOS change. The phone already opens the thread named in `command_result`, and its thread view shows once that id is in its thread list.

- `projectThreads` (`phone-projection.ts`) puts one `ThreadSummary` per start first, newest first: `id` = start id, `project_id` = `rootWorkspaceId`, `title` "New thread", `status` `running` or `failed`, `needs_you` false. It skips a start whose project is not listed. The session of a start is not in the sidebar model, so it is not listed either.
- `threadStartTranscript(start): TimelineTranscriptItem[]` in `phone-projection.ts`: a user message with the prompt, then per step a tool item with `toolName` "setup", `status` `running` / `success` / `error`, and `label` = the step label, or `"<label>: <error>"` for the failed step. `projectTranscript(threadStartTranscript(start), start.status === "running" ? "running" : "failed")` gives the phone entries, so a running step is streaming.
- `PhoneView` keeps the subscribed key as a string (`openKey`) instead of a resolved ref. On each refresh it uses the start when the key names one, else the session when the key names one (as today) (cards empty, transcript from `threadStartTranscript`), else no transcript. When setup ends, the same key names the session, so the next refresh sends that session's transcript under the same id; `diffProjection` already handles a changed transcript of the same thread.
- `handlePhoneStart` does not change. Its host's `startThread` now resolves once the start is registered.
- A command the phone sends to a starting thread is refused with "The thread is still being set up".

### 8. A failed setup keeps its thread

TASK-281.24 AC #4 says a failed start "removes the placeholder thread and shows the error". The user asked for the actions and the error inline. So the starting thread stays, marked failed, with its steps and error, until the user dismisses it on the desktop or the app quits. The phone shows it as a failed thread. The backlog AC should be reworded to match.

### 9. Tests

- `apps/desktop/tests/core/new-thread-start.spec.ts`: replace "a start held while pi starts shows its progress, then the thread opens" with the held Worktree scenario, use `startStopWorkRig` with a `makeGitWorkspace` project and `envOverrides: { PI_APP_TEST_RUNTIME_START_GATE: gate }`, and create the gate file only after Start thread is enabled. Replace "a start that main reports as failed keeps the prompt and shows the error" with the failed Worktree scenario (keep its `.git/worktrees` trick). Add the measurement scenario: read the Electron process's standard output for `[thread-start] ` lines and print a table with `console.log`. Keep "startThreadFromSurface reports a rejected start as a failed start" and "a start that fails after New thread was reopened shows no error on the new draft".
- `apps/desktop/tests/unit/thread-start.spec.ts` (new): the runner scenario. Build the fake host like `makeStore` in `phone-start.spec.ts`, with a temporary `worktreeRoot`, and await `done`.
- `apps/desktop/tests/unit/phone-start.spec.ts`: change the rejected host's error to "Unknown workspace: P1". Delete "a phone start keeps the window where it is and a failed start removes its worktree"; its parts move to the runner and remote-api scenarios.
- `apps/desktop/tests/unit/phone-view.spec.ts`: the failed start scenario, with `stateOf(..., { threadStarts: [...] })` from `phone-fake-host.ts`.
- `apps/desktop/tests/core/remote-api.spec.ts`: the phone start scenario, with `launchPhoneApp` given the gate in `envOverrides` (add that option to `launchPhoneApp`) and `pairInteractive`.
- `apps/desktop/tests/helpers/electron-app.ts`: `startThreadFromSurface` counts the start view as a registered click, waits for the composer or a failed start view, and on a failed start throws `The thread start failed: <alert text>`.

## Spikes and assumptions

Run on 2026-12-22 in `/tmp/ints-spike`, outside the worktree, with Node 26 and the primary checkout's `@earendil-works/pi-coding-agent` 1.8.0.

- Planned worktree path (`path-spike.mjs`): a repository under `mkdtemp(tmpdir())` (`/var/folders/...`, where `/var` links to `/private/var`), worktree roots `wt-root` and `Application Support/wt root`. `join(realpath(dirname(p)), basename(p))` was `/private/var/.../say-hello-abc123`. After `git worktree add` at that path, `realpath` of it was the same string for both roots (`equal: true`). The unplanned path differed from the real one (`requestedEqual: false`). Result: the worktree's workspace id can be planned before git runs, and it must be planned this way. `git worktree add` took 99 to 162 ms.
- Preset session id (`id-spike.mjs`): `SessionManager.create(cwd, sessionDir, { id: randomUUID() })` gave `getSessionId()` equal to the preset id, and the session file name holds it. An id with `:` is refused ("Session id must be non-empty, contain only alphanumeric characters..."), so a UUID fits and a `start:` prefix would not.
- Read in code: the driver builds a session's ref from `workspace.workspaceId` and `session.sessionId` (`createRecord`), and the workspace id from `realpath` of the path (`createCanonicalWorkspaceRef`). So a preset id and a planned path give the planned ref.
- Read in code: the runtime router's `createSession` needs no id before the call (it adopts a temporary family by the returned ref), and `syncWorkspace` runs in the already running workspace runtime. So the runtime start gate created after the app is ready holds only the new thread's "Starting pi" step.
- Read in code: the phone core opens the thread named in `command_result` and sends `subscribe` (`open_thread`); its thread view needs that id in its list (`open_summary`); the sheet closes when the thread view shows. The phone view answers `subscribe` with a full snapshot. So answering with the planned id and listing the start is enough for the sheet to close; the protocol already carries tool entries with `streaming` and `tool.failed`.
- Read in code: the window's state actions are serialized (`SerializedActionQueue` in `window-owner.ts`), and `startThread` runs as one. So today a held start also holds every other action of that window.
- Read in code: the precedent for a non-thread sidebar row with its own view is the script run (`selectedRunId`, `activeView: "run"`, `selectScriptRun`, `ScriptRunRow`, `ScriptRunSurface`). This design copies that shape.

## Risks / Trade-offs

- Quitting during setup is not handled. A worktree or a session may stay without its first message. Today's start has the same gap.
- A failed start's prompt is only shown, not put back into New thread. The user copies it.
- The measurement test runs with a scripted model and test fixtures. It does not reproduce the user's 30 seconds; the user sees real times in the step rows and in the `[thread-start]` log line.
- Core tests that call `startThread` and read the selected session right after the call now see the start view first. The helper change covers `startThreadFromSurface`; other callers are found by running the start-related suites (see tasks).

## Review bar

The checks prove:

- on the real Electron surface, with the new thread's pi held: the start answers and shows at once in the sidebar and the window, with the prompt and the steps in order, done steps with a time and the running step marked; the row reopens the view; after release the same window shows the thread, the first message is sent once and answered, and the auto title replaces "New thread";
- on the real Electron surface: a worktree step failure shows inside the starting thread and on its row, nowhere else, sends nothing, and Dismiss removes it;
- in a unit test of the runner: a failed pi session removes the start's own worktree (path and branch), sends nothing and leaves the start failed with the error on the right step; a failed "Opening thread" refresh is attempted once and leaves the start failed, with nothing sent and no hand-over; the session is created with the start's id; a finished start sends its first message once while still listed, then hands over, then leaves the list;
- with a real Electron app and a Rust test phone over a local relay: the phone's start is answered while pi is held, listed as running, its transcript shows the prompt and the running step, the same id later carries the reply without a new subscribe, and the window keeps its thread;
- in a unit test: a failed start is listed on the phone as failed, with the error in the failed step's entry;
- that main logs the time of each step, in order, for a Local and a Worktree start.

The checks leave out, as accepted risk:

- the iOS screens (no iOS change; the sheet closing on `command_result` is existing, covered behaviour);
- styling and layout of the start row and the start view;
- a second window that shows the starting thread at hand-over;
- the desktop start of a thread with image attachments (the runner passes them on as `launchThread` did);
- quitting during setup, and the real-world duration of each step.
