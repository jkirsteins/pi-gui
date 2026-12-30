## Context

The phone's thread list draws each project header with `ProjectHeaderView` (`apps/ios/Pi/Views/ThreadRowView.swift`), used in `apps/ios/Pi/Views/ThreadListView.swift`. It shows only the icon and the name.

The desktop folder row is `WorkspaceFolderContent` in `apps/desktop/src/features/threads/sidebar.tsx`. It has:

- fold and unfold, with an active count while folded (`folderActivity` in `apps/desktop/contracts/thread-groups.ts`); the desktop keeps its folded projects in shared app state (`collapsedWorkspaceIds`);
- "+" (New thread in the project);
- the Run button (`RunMenuButton`, primary projects only);
- the "..." menu: Open folder, Remove worktree (only when the folder has a linked worktree), Edit name, Hide icon (only with an icon), Detect icon again, Remove.

The menu actions are in `apps/desktop/src/features/threads/hooks/use-workspace-menu.tsx`. Remove and Remove worktree ask with `window.confirm` first. The renderer calls the IPC handlers in `apps/desktop/electron/ipc/register-desktop-ipc.ts`. Those wrap each store action in `withActionErrorScope(() => windows.runStateAction(window, action), rendererId)`. The store actions record their errors with `withError`, which calls `recordActionError`; they do not throw. The scope returns the state with `actionError` set.

Script runs live in `ScriptRunOwner` (`apps/desktop/electron/project-runs/script-run-owner.ts`) behind `AppStore` (`listProjectScripts`, `startScriptRun`, `stopScriptRun`, `getScriptRunOutput`, `subscribeToScriptRunOutput`). `state.scriptRuns` holds every run record.

The phone side: wire types in `crates/pi-remote-protocol/src/envelope.rs` (version 4 today), the desktop's phone handlers in `apps/desktop/electron/remote/` (`phone-view.ts` routes messages), the Crux core in `crates/pi-remote-core`, and the SwiftUI app in `apps/ios`.

## Goals / Non-Goals

Goals (all user decisions from discuss):

- Parity with the desktop project header, except Open folder.
- Fold and unfold on the phone. The phone keeps its own folded projects and never changes the desktop's. A folded project shows its count of active threads.
- "+" opens the existing New thread sheet with that project chosen.
- "..." offers Edit name, Hide icon (only with an icon), Detect icon again, Remove worktree (only where the desktop offers it) and Remove. Remove and Remove worktree ask for confirmation on the phone first.
- The Run menu on primary projects lists the scripts and starts one on the Mac. The phone shows the run's live output and can stop the run.
- Every action is checked by the desktop as strictly as renderer IPC and runs the desktop's own action.

Non-Goals:

- Open folder on the phone.
- Any change to the desktop sidebar, its thread rows or its Run menu.
- Run rows in the phone's thread list. The phone reaches a running script through the Run menu's Show.
- ANSI colours in the phone's run output (plain text only).
- The Run menu's search field, Pinned section and pinning.
- The amber and pulsing name of a folded desktop folder; the phone shows only the count.
- Showing projects with no thread in the phone's list (the current rule stays).
- Unfolding a folded project when "+" is used. The phone opens the new thread right away, so nothing lands hidden.

## Decisions

### 1. Protocol version 5

A frame that does not decode closes the session (spike S3). So the phone sends the new messages only on version 5 or higher. The desktop sends the new messages only as answers to them, so an older phone never gets one. New optional fields on `Project` and `command_result` are ignored by an older phone (spike S3).

`crates/pi-remote-protocol/src/lib.rs`:

- `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 5 }`.
- New `pub const PROJECT_ACTIONS_SINCE_VERSION: u16 = 5;` with the doc comment "The first protocol version that has project commands, script lists and run output."

`crates/pi-remote-protocol/src/envelope.rs` (all new types get `#[typeshare]` and `#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]`, plus `Copy` for `RunState`):

```rust
/// What the phone asks a project header to do. Needs protocol version 5.
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum ProjectAction {
    Rename { name: String },
    HideIcon,
    DetectIcon,
    RemoveWorktree,
    Remove,
    RunScript { script: String },
    StopRun { run: String },
}

/// One script of a project.
pub struct Script {
    pub id: String,
    pub name: String,
    pub command: String,
    /// The id of the script's active run, when it runs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub run: Option<String>,
}

/// The scripts of one source: `package.json`, a package name, or `Makefile`.
pub struct ScriptGroup { pub label: String, pub scripts: Vec<Script> }

/// A project's scripts, or why they cannot be listed.
pub struct ScriptList {
    pub project: String,
    /// The project folder's name; empty with an error.
    pub folder: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub groups: Vec<ScriptGroup>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[serde(rename_all = "snake_case")]
pub enum RunState { Running, Succeeded, Failed, Stopped }

/// The header of a watched run and its new output.
pub struct RunOutput {
    pub run: String,
    pub name: String,
    pub command: String,
    pub state: RunState,
    /// The desktop's end label, for example "Exit code 3" or "Stopped (app quit)".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ended: Option<String>,
    /// Output text, with its ANSI escape codes.
    pub text: String,
    /// True when `text` replaces all output the phone holds; false when it follows it.
    pub replace: bool,
}
```

New `Message` variants:

- `ProjectCommand { id: String, project: String, action: ProjectAction }`, doc "A header action for a project. Needs protocol version 5."
- `ScriptsRequest { project: String }`
- `Scripts(ScriptList)`
- `WatchRun { #[serde(default, skip_serializing_if = "Option::is_none")] run: Option<String> }`, doc "Chooses the one run whose output the phone follows, or none."
- `RunOutput(RunOutput)`
- `RunMissing { run: String }`

`CommandResult` gets `#[serde(default, skip_serializing_if = "Option::is_none")] run: Option<String>`, doc "The run a `run_script` started." `Project` gets `#[serde(default, skip_serializing_if = "is_false")] offers_run: bool` and `offers_remove_worktree: bool` the same way.

The JSON, checked by the protocol scenario (verified with serde in spike S4):

```json
{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"rename","content":{"name":"New"}}}}
{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"hide_icon"}}}
{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"detect_icon"}}}
{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"remove_worktree"}}}
{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"remove"}}}
{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"run_script","content":{"script":"root:dev"}}}}
{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"stop_run","content":{"run":"run-a"}}}}
{"type":"scripts_request","content":{"project":"p"}}
{"type":"scripts","content":{"project":"p","folder":"pi-gui","branch":"main","groups":[{"label":"package.json","scripts":[{"id":"root:dev","name":"dev","command":"vite","run":"run-a"},{"id":"root:build","name":"build","command":"tsc -b"}]}]}}
{"type":"scripts","content":{"project":"nope","folder":"","error":"Unknown project"}}
{"type":"watch_run","content":{"run":"run-a"}}
{"type":"watch_run","content":{}}
{"type":"run_output","content":{"run":"run-a","name":"dev","command":"pnpm run dev","state":"failed","ended":"Exit code 3","text":"done\n","replace":true}}
{"type":"run_missing","content":{"run":"gone"}}
{"type":"command_result","content":{"id":"c1","ok":true,"run":"run-a"}}
{"id":"p","name":"P","offers_run":true,"offers_remove_worktree":true}
```

Export the new types from `lib.rs`. Regenerate the TypeScript and Swift files. In `README.md`, add version 5 to the version list and the messages list, and say that the desktop sends `scripts`, `run_output` and `run_missing` only as answers.

The existing core test `ending_answers_stop_retrying` (`crates/pi-remote-core/tests/pairing.rs`, case c) uses a desktop of versions 5 to 5 as incompatible. Change it to 6 to 6 and the expected phone range to 1 to 5. Its scenario text does not name these numbers.

### 2. Projection: the header offers

In `projectThreads` (`apps/desktop/electron/remote/phone-projection.ts`), for each folder of the sidebar model:

- `offers_run: true` when `folder.kind === "primary"`. This is the sidebar's condition for `RunMenuButton`.
- `offers_remove_worktree: true` when `linkedWorktreeOf(state, folder.id)` returns a record. This is the sidebar's condition for Remove worktree.

New in `apps/desktop/contracts/workspace-roots.ts`:

```ts
/** The worktree record whose linked workspace is this workspace, as the sidebar's Remove worktree uses it. */
export function linkedWorktreeOf(
  state: DesktopAppState,
  workspaceId: string,
): WorktreeRecord | undefined;
```

It returns the first record of `Object.values(state.worktreesByWorkspace).flat()` whose `linkedWorkspaceId === workspaceId`. This is the same rule as `linkedWorktreeByWorkspaceId` in `apps/desktop/src/app/workspace-context.ts`. The renderer is not changed.

In practice only an orphan worktree folder (a worktree whose project is not in the app) gets `offers_remove_worktree`, because a worktree of a listed project is not a folder.

### 3. Header actions on the desktop

New file `apps/desktop/electron/remote/phone-projects.ts`:

```ts
export interface PhoneProjectHost {
  snapshot(): DesktopAppState;
  /** Runs a store action like a window request: in the window action queue, with no window's view, inside an action error scope. */
  runAction(action: () => Promise<DesktopAppState>): Promise<DesktopAppState>;
  renameWorkspace(workspaceId: string, displayName: string): Promise<DesktopAppState>;
  hideWorkspaceIcon(workspaceId: string): Promise<DesktopAppState>;
  detectWorkspaceIcon(workspaceId: string): Promise<DesktopAppState>;
  removeWorkspace(workspaceId: string): Promise<DesktopAppState>;
  removeWorktree(input: RemoveWorktreeInput): Promise<DesktopAppState>;
  listProjectScripts(workspaceId: string): Promise<ProjectScriptCatalog>;
  /** Starts a script like the Run menu and returns the new run's id. */
  startScriptRun(workspaceId: string, scriptId: string): Promise<string>;
  stopScriptRun(runId: string): Promise<unknown>;
}

export function handlePhoneProjectCommand(
  raw: unknown,
  host: PhoneProjectHost,
): Message | Promise<Message> | undefined;
export function handlePhoneScriptsRequest(
  raw: unknown,
  host: PhoneProjectHost,
): Promise<Message> | undefined;
```

`handlePhoneProjectCommand`, stop at the first failure:

1. Take `id` like `handlePhoneCommand`: no answer when it is not a string of 1 to `MAX_COMMAND_ID_CHARS` characters.
2. `expectPhoneProjectCommand(raw)` (new, in `apps/desktop/electron/ipc/request-validation.ts`). It checks a record with `id` (string), `project` (non-empty string) and `action`: a record whose `type` is one of the seven action types; `rename` needs `content.name` (string), `run_script` needs `content.script` (non-empty string), `stop_run` needs `content.run` (non-empty string). A `TypeError` answers `ok` false with its message. Any other type, such as `open_folder`, is a `TypeError`.
3. Find the folder with `id === project` in `buildThreadSidebarModel(state).folders`. None: "Unknown project".
4. By action:
   - `rename`: `host.runAction(() => host.renameWorkspace(project, name))`. The name goes as sent; the store trims it and refuses an empty one, as for a window.
   - `hide_icon`, `detect_icon`, `remove`: `host.runAction` with `hideWorkspaceIcon`, `detectWorkspaceIcon`, `removeWorkspace`.
   - `remove_worktree`: `linkedWorktreeOf(state, project)`; none: "This project has no worktree to remove". Else `host.runAction(() => host.removeWorktree({ workspaceId: worktree.rootWorkspaceId || project, worktreeId: worktree.id }))`, the sidebar's input.
   - `run_script`: `folder.kind !== "primary"`: "Scripts can only run in a project folder". Else `host.startScriptRun(project, script)`; success answers `ok` true with `run` set to the returned id.
   - `stop_run`: `folder.kind !== "primary"`: "Scripts can only run in a project folder". No record in `state.scriptRuns` with this id and `workspaceId === project`: "Unknown run". Else `host.stopScriptRun(run)` and answer `ok` true.
5. A `runAction` result with `actionError` answers `ok` false with that error. A rejection answers `ok` false with `error.message` (an `Error`) or "The action failed." Errors are cut to `ERROR_MAX_CHARS`.

Extend `commandResult(id, error?, thread?)` in `phone-commands.ts` to `commandResult(id, error?, extra?: { thread?: string; run?: string })` and update its callers.

`handlePhoneScriptsRequest`: no answer when `project` is not a non-empty string. Unknown folder: `{ project, folder: "", error: "Unknown project" }`. Not primary: `error: "Scripts can only run in a project folder"`. Else `host.listProjectScripts(project)` and answer `{ project, folder: catalog.folderName, branch: catalog.branchLabel, groups }`. Each script is `{ id, name, command: displayCommand, run }`, where `run` is the id of the record in `state.scriptRuns` with this `workspaceId`, this `scriptId` and `state === "running"`. Labels and names are cut to 120 characters and commands to 200 with `cutChars`. Scripts are kept in order while the message's UTF-8 JSON is at most 32768 bytes; the rest, and groups left empty, are dropped. A rejection answers `error` with its message.

Routing in `PhoneView.receive` (`phone-view.ts`): `case "project_command"` and `case "scripts_request"` call the handlers with `this.host.projects` and send the answer like the `command` case (also after a promise, unless disposed). `PhoneViewHost` gets `readonly projects: PhoneProjectHost`.

Store, in `apps/desktop/electron/application/app-store.ts`: move the body of `startScriptRun` into `private async launchScriptRun(workspaceId, scriptId): Promise<ScriptRunRecord>`. `startScriptRun` calls it and returns `copyStateSharingChildren(this.state)` as today. New `async startScriptRunFromPhone(workspaceId: string, scriptId: string): Promise<string>` returns `(await this.launchScriptRun(workspaceId, scriptId)).id`.

Wiring in `apps/desktop/electron/main.ts`, in the phone view host:

```ts
projects: {
  snapshot: () => store.snapshot(),
  runAction: (action) => withActionErrorScope(() => windowOwner.runStateAction(undefined, action)),
  renameWorkspace: (id, name) => store.renameWorkspace(id, name),
  hideWorkspaceIcon: (id) => store.hideWorkspaceIcon(id),
  detectWorkspaceIcon: (id) => store.detectWorkspaceIcon(id),
  removeWorkspace: (id) => store.removeWorkspace(id),
  removeWorktree: (input) => store.removeWorktree(input),
  listProjectScripts: (id) => store.listProjectScripts(id),
  startScriptRun: (id, script) => store.startScriptRunFromPhone(id, script),
  stopScriptRun: (runId) => store.stopScriptRun(runId),
},
```

`runStateAction(undefined, ...)` queues the action with the window actions and applies no window's view (`beginAction` with no window). The store's error handling also sets `lastError` as it does for every action; that is the desktop's normal behaviour.

### 4. Run watching on the desktop

New file `apps/desktop/electron/remote/phone-run-watch.ts`:

```ts
export interface PhoneRunHost {
  snapshot(): DesktopAppState;
  subscribe(listener: (state: DesktopAppState) => void): () => void;
  runOutput(runId: string): Promise<ScriptRunOutputSnapshot>;
  subscribeToOutput(listener: (chunk: ScriptRunOutputChunk) => void): () => void;
}
export const RUN_OUTPUT_INTERVAL_MS = 250;
export class PhoneRunWatch {
  constructor(host: PhoneRunHost, send: (message: Message) => void, clock: Clock);
  watch(run: string | undefined): void;
  dispose(): void;
}
```

`Clock` is the same `now`, `setTimer` and `clearTimer` shape that `PhoneView` takes. `PhoneView` makes one `PhoneRunWatch` with its clock, routes `case "watch_run"` to `watch(content.run)` (a non-string run counts as none), and disposes it in `dispose()`. `PhoneViewHost` gets `readonly runs: PhoneRunHost`. In `main.ts`: `runs: { snapshot: () => store.snapshot(), subscribe: (l) => store.subscribe(l), runOutput: (id) => store.getScriptRunOutput(id), subscribeToOutput: (l) => store.subscribeToScriptRunOutput(l) }`.

Rules:

- `watch(run)` ends the current watch first: unsubscribe, clear the timer, forget pending text. `watch(undefined)` stops there.
- A run with no record in `snapshot().scriptRuns`: send `run_missing` at once and watch nothing.
- Else subscribe to output chunks first, then call `runOutput(run)`. Hold the chunks of this run that arrive before the read resolves. Ignore chunks of other runs.
- When the read resolves with `{ text, end }` (and the watch is still this one): `text` becomes the pending text, marked to go as `replace` true, and `sent = end`. It goes through the pacing below like any other output, so a new watch never sends sooner than 250 ms after the last `run_output` of an earlier watch (review fix round 1). The message holds the longest end of the pending text, cut at a whole character, for which it fits.
- Each chunk `{ start, data }` adds only what lies past `sent`: nothing when `start + data.length <= sent`, else `data.slice(Math.max(0, sent - start))`, and `sent` becomes `start + data.length`. Held chunks go through the same rule after the snapshot. This removes the overlap of spike S2.
- Each state change: when the record's header (name, command, state, ended) differs from the last sent header, mark a header change. When the record is gone, send `run_missing` and end the watch.
- Pacing: after a send at time `t`, the next `run_output` goes at the earliest at `t + RUN_OUTPUT_INTERVAL_MS`, whatever run it is for. `t` belongs to the watcher, not to one watch. Pending text or a header change schedules one flush at `max(now, t + 250)`. One flush sends one message.
- A flush sends `replace` false with all pending text when the message fits. When it does not fit, it sends `replace` true with the longest end of the pending text that fits. Pending text is then empty.
- Header: `name` is `scriptName`, `command` is `argv.join(" ")`, `state` is the record's state, `ended` is `scriptRunEndLabel(record)`. Name cut to 120 characters, command to 200.
- "Fits" means the message's UTF-8 JSON is at most 65519 bytes. Measure with `Buffer.byteLength(JSON.stringify(message))`; escape codes take 6 bytes each in JSON (spike S1).
- After `dispose()` nothing is sent.

The relay closes a client that sends more than 50 frames a second beyond a burst of 100 (spike S5). Transcript pushes go at most every 50 ms (20 a second). Run output adds at most 4 a second, so the desktop stays well under the limit.

### 5. Core: the `Prefs` effect and folding

New effect in `crates/pi-remote-core/src/effects.rs` and `effect.rs`:

```rust
/// A request to the phone's local preference store (not the secure store).
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum PrefsOperation { Load, Save { value: Vec<u8> } }

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum PrefsOutput { Loaded { value: Option<Vec<u8>> }, Done }
```

`Effect` gets `Prefs(PrefsOperation)`. Internal events (`#[serde(skip)] #[facet(skip)]`): `PrefsLoaded(Option<Vec<u8>>)` and `PrefsDone`. `PrefsDone` is quiet (no render), like `StoreDone`.

- `Event::Start` (in the starting state) also requests `PrefsOperation::Load`, next to the secure store load. `PrefsLoaded` decodes the bytes as UTF-8 JSON `{"folded":["<project id>", ...]}` into `Model.folded: BTreeSet<String>`. Bytes that do not decode leave `folded` empty.
- New `Event::ToggleProject { project: String }`: when `project` is a listed project of the view, add it to `folded` or remove it, then request `PrefsOperation::Save` with `{"folded":[...]}`, ids sorted (the `BTreeSet` order). It sends no message to the desktop. It works in every state: online, stale, offline and demo.
- `ProjectView` gets `folded: bool` and `active: u32`. For a folded project, `threads` is empty and `active` is the number of the rows it would list whose `indicator` is `Waiting`, `Running` or `RunningRolledUp`. These are the phone's marks for the desktop's "waiting" and "running" (the desktop counts a lead with a running worker too). An unfolded project has `active` 0.

The iOS shell keeps the bytes in `UserDefaults.standard` under the key `pi.prefs` (`Load` returns `data(forKey:)`, `Save` calls `set(_:forKey:)`, both resolve at once).

The test shell in `crates/pi-remote-core/tests/common/mod.rs` gets `pub prefs: Option<Vec<u8>>`, a `log.prefs: Vec<PrefsOperation>`, and answers `Prefs` requests from `prefs` at once (a save sets it).

### 6. Core: "+" chooses the project

- New `Event::OpenNewThread { project: Option<String> }` sets `Model.new_thread_project`.
- `NewThreadView` gets `project: Option<String>`: `new_thread_project` when the New thread part lists it, else the first listed project, else none.
- The iOS "+" sends `OpenNewThread` with its project and opens the sheet. The toolbar's New thread button sends `OpenNewThread` with none. The sheet starts on `newThread.project`.

### 7. Core: the header menu

Header actions are possible when `state == Online`, the view is not stale, and `peer_version >= Some(PROJECT_ACTIONS_SINCE_VERSION)`. The demo has no header actions (the demo host does not handle the new messages). Folding and "+" do not need this.

View, in `crates/pi-remote-core/src/view.rs`:

```rust
pub struct ProjectMenuView {
    /// Whether the menu offers Hide icon: the project has an icon.
    pub hide_icon: bool,
    /// Whether the menu offers Remove worktree.
    pub remove_worktree: bool,
    /// Whether the header has a Run button.
    pub run: bool,
}
pub struct ConfirmView { pub project: String, pub title: String, pub button: String }
```

`ProjectView` gets `menu: Option<ProjectMenuView>` (none when header actions are not possible), `pending: bool` and `error: Option<String>`. `ViewModel` gets `confirm: Option<ConfirmView>`.

Events:

- `RenameProject { project: String, name: String }`: trims the name; an empty name or the project's current name sends nothing (the desktop menu does the same). Else sends `rename` with the trimmed name.
- `ProjectAction { project: String, action: HeaderAction }`, with `#[repr(C)] pub enum HeaderAction { HideIcon, DetectIcon, RemoveWorktree, Remove }`. `HideIcon` needs `menu.hide_icon`, `RemoveWorktree` needs `menu.remove_worktree`; otherwise nothing happens. `HideIcon` and `DetectIcon` send at once. `Remove` and `RemoveWorktree` set `confirm` and send nothing:
  - Remove: title "Remove <name> from pi-gui? This will not delete any files.", button "Remove".
  - Remove worktree: title "Remove worktree <name>? This removes the git worktree from disk.", button "Remove worktree".
    These are the desktop's `window.confirm` texts, with the project name for the worktree name.
- `ConfirmProjectAction`: clears `confirm` and sends its action when header actions are still possible; otherwise only clears it. `CancelProjectAction`: clears `confirm`.

Sending: a project command gets the next `c<n>` id from `command_counter`, like other commands. It is recorded as `PendingProjectCommand { id, project, origin }`, with `origin` one of `Header`, `RunMenu` and `RunView`. While a project has a pending command, every new project command for that project sends nothing; other projects are not blocked. `ProjectView.pending` is true while the project has one. A new action clears that origin's error.

Answers (`command_result` with a pending project command's id): remove the pending command. `ok` false shows the error (or "The desktop refused the command.") at its origin: `ProjectView.error` for `Header`; `RunMenuView.error` for `RunMenu` only while the open Run menu is that project's; `RunScreenView.error` for `RunView` only while the open run is the run the command stops. When that menu or run is no longer open, the error shows on the project's header instead, so it never lands on another project or run (review fix round 1). When the session ends, every pending project command ends and shows `NOT_CONFIRMED` ("Not confirmed: the connection was lost.") by the same rule.

### 8. Core: the Run menu

```rust
pub struct ScriptRowView { pub id: String, pub name: String, pub command: String, pub run: Option<String> }
pub struct ScriptGroupView { pub label: String, pub scripts: Vec<ScriptRowView> }
pub struct RunMenuView {
    pub project: String,
    pub name: String,
    /// "Runs in <folder> on <branch>", or "Runs in <folder>" with no branch; none while loading.
    pub subtitle: Option<String>,
    pub loading: bool,
    pub pending: bool,
    pub groups: Vec<ScriptGroupView>,
    /// "No scripts found in package.json or Makefile", or the desktop's error.
    pub message: Option<String>,
    /// The error of a start or stop from the menu.
    pub error: Option<String>,
}
```

`ViewModel` gets `run_menu: Option<RunMenuView>`.

- `OpenRunMenu { project }`: needs header actions and `menu.run`. Sends `scripts_request` and shows the menu as loading.
- A `scripts` answer for the open menu's project fills it; others are ignored. No groups and no error: `message` "No scripts found in package.json or Makefile". An error: `message` is the error.
- `RunScript { project, script }`: sends `run_script` with origin `RunMenu`. An `ok` answer with `run` closes the menu and opens the run view for that run (decision 9). An `ok` answer without `run` only ends pending.
- `ShowRun { project, run }`: closes the menu and opens the run view.
- `StopRun { project, run }`: sends `stop_run` with origin `RunMenu`.
- `CloseRunMenu`: clears the menu.
- `RunMenuView.pending` is true while the menu's project has a pending project command.

### 9. Core: the run view

New module `crates/pi-remote-core/src/runs.rs` holds the open run and the output text.

```rust
#[repr(C)] pub enum RunStateView { Running, Succeeded, Failed, Stopped }
pub struct RunScreenView {
    pub id: String,
    pub project: String,
    pub name: Option<String>,
    pub command: Option<String>,
    pub state: Option<RunStateView>,
    pub ended: Option<String>,
    /// The output as plain text.
    pub text: String,
    /// True until the first `run_output`.
    pub loading: bool,
    /// "This run is no longer available." after `run_missing`.
    pub missing: Option<String>,
    pub can_stop: bool,
    pub pending: bool,
    pub error: Option<String>,
}
```

`ViewModel` gets `run: Option<RunScreenView>`.

- Opening a run (decision 8) sets the open run with its project and sends `watch_run` with it. Only on version 5 or higher.
- `run_output` for the open run sets the header. `replace` true replaces the held output; false appends.
- The core holds at most 65536 bytes of raw output. When it holds more, it drops from the start up to and including the first `\n` after the excess; with no such `\n`, it cuts at the first character boundary after the excess.
- `text` is the held output cleaned, in one pass from the start:
  - `ESC [` then parameter and intermediate bytes then one final byte from `@` to `~` is removed (CSI).
  - `ESC ]` up to and including `BEL` or `ESC \` is removed (OSC).
  - `ESC` and the next character is removed (other escapes).
  - An escape not complete at the end of the held output is left out of `text` and kept raw, so the next `run_output` completes it.
  - `\r\n` is a line break. A `\r` followed by other text drops the text of the current line so far.
  - Other control characters except `\n` and `\t` are removed.
- `run_missing` for the open run sets `missing`.
- `StopOpenRun`: needs header actions, state running and no pending command for the project. Sends `stop_run` with origin `RunView`. `can_stop` is exactly that condition.
- `CloseRun`: clears the open run and, on version 5 or higher with a live session, sends `watch_run` with no run.
- After a new session's handshake, when a run is open and the session is version 5 or higher, the core sends `watch_run` for it right after its `subscribe` (`connection.rs`).

### 10. iOS

All in `apps/ios/Pi`. Visuals are checked by the user on TestFlight.

- `Shell/CoreShell.swift`: handle `.prefs` with `UserDefaults` (decision 5).
- `Views/ThreadRowView.swift`, `ProjectHeaderView`: takes the project and the core. Tapping the name area sends `toggleProject`, with a chevron for the fold state. A folded project with `active > 0` shows the count after the name. On the right: a spinner while `pending`; the Run button (SF Symbol `play`) when `menu.run`, which sends `openRunMenu`; "+" when `core.view.newThread.available`, which sends `openNewThread(project:)` and opens the New thread sheet; and a "..." `Menu` with Edit name, Hide icon (when `menu.hideIcon`), Detect icon again, Remove worktree (when `menu.removeWorktree`, destructive) and Remove (destructive), only when `menu` is set. `error` shows under the header in the error colour.
- Edit name opens an `alert` with a text field holding the current name, and Save sends `renameProject`.
- `ThreadListView` shows `core.view.confirm` as a `confirmationDialog` whose destructive button (the confirm's `button`) sends `confirmProjectAction`, and Cancel sends `cancelProjectAction`.
- New `Views/RunMenuSheet.swift`: a sheet shown while `core.view.runMenu` is set. Title is the project name, then the subtitle, then each group with its scripts (name, command). A row with `run` shows Show and Stop; others show Run. `message` and `error` show as text. A spinner shows while loading. Closing sends `closeRunMenu`.
- New `Views/RunOutputSheet.swift`: a sheet shown while `core.view.run` is set. Header: name, command, state and `ended`. Body: `text` in a monospaced, selectable, scrolling view that keeps the bottom in view while new text arrives. Stop when `canStop`, which sends `stopOpenRun`. `missing` and `error` show as text. Closing sends `closeRun`.
- `NewThreadSheet` starts on `newThread.project` instead of the first project. The toolbar New thread button sends `openNewThread(project: nil)` first.

### 11. Demo

The demo host does not change. It has no header actions, so no project has a menu and no Run button in the demo. Folding and "+" work in the demo.

## Review bar

The scenario checks prove:

- The protocol: the exact JSON of every new message and field, and that older JSON is unchanged.
- The desktop: the projection's header offers; the header action handler's checks, its calls to the store actions through the queued, error-scoped `runAction`, and its answers, including the store's recorded error; the script list's shape, cuts and running marks; the start and stop answers and their checks; the run watcher's tail, de-duplication, pacing, size limit, header changes, missing runs and ending. All with fake hosts and a fake clock.
- The core: folding, the active count, the preference save and load through the `Prefs` effect, "+" choosing the project, every header event's message or its absence, confirmation, pending, errors and their origin, connection loss, the version and demo gating, the Run menu flow, the run view's output cleaning and cap, stop, close and the re-watch after a reconnect. All with the fake shell and fake desktop.
- iOS: only that the app builds, that `CoreShell.perform` handles every core effect, `Prefs` included, with no `default` case, and that the privacy manifest declares `UserDefaults` with `CA92.1`. The switch has no `default` today, so a missing case fails the build (Swift 6, warnings as errors). The preference bytes' format is core logic, checked by the folding scenario.

They leave out (accepted risk):

- The real store actions and their effects (rename, icons, removals, script discovery, starting and stopping processes). They are the desktop's existing code and keep their own checks; no check in this change runs them.
- The wiring in `main.ts` and `AppStore.startScriptRunFromPhone`, which are thin glue.
- The real `ScriptRunOwner` chunk timing. The watcher's de-duplication is checked against fake chunks shaped like the owner's (spike S2).
- The real relay's rate limit; the pacing is checked, the relay is not run.
- Everything the iOS views draw and do: layout, menus, the alert, the dialog, the sheets, scrolling, the events they send, the `UserDefaults` key `pi.prefs` and the sheet's starting project. The repository has no host-run Swift test target for the app, only the simulator UI tests the epic rule excludes. The user checks these on TestFlight.

## Size

The change has 14 scenarios. The gate counts the two copied scenarios of the modified version requirement; only one of them changes. So 13 are new or changed.

Estimate: about 4,000 changed lines with tests and generated files.

| Part                                                                      | Product             | Tests              |
| ------------------------------------------------------------------------- | ------------------- | ------------------ |
| Protocol crate (envelope, lib, README, generated)                         | 180 + 220 generated | 120                |
| Desktop (projection, handler, run watcher, validation, store, view, main) | 650                 | 750 (3 unit specs) |
| Core (effects, view, app, runs, connection, test shell)                   | 900                 | 900 (2 test files) |
| iOS (header, two sheets, shell, New thread sheet)                         | 450                 | 0                  |

This is larger than pull request #192 (about 3,700 lines). The recommended split is two backlog subtasks of TASK-360. Each ships something usable on the phone:

1. "Phone project headers fold, start threads and edit projects": version 5 with `project_command` limited to rename, hide icon, detect icon, remove worktree and remove; `offers_remove_worktree`; the desktop's header action handler; the core's folding, `Prefs`, "+", header menu and confirmation; the iOS header and dialogs. Scenarios: the protocol (without the run messages), projection offers, header actions, fold, "+", both header menu scenarios, iOS build.
2. "Phone Run menu starts project scripts and shows their live output": version 6 with `run_script`, `stop_run`, `offers_run`, the script list and the run messages; the desktop script handling and run watcher; the core's Run menu and run view; the iOS sheets. It waits on the first.

If the user keeps one change, the contract stays as written. If the user picks the split, the designer cuts this change to the first slice and the second slice gets its own change.

## Spikes and assumptions

- S1, JSON size of escape codes: `node -e` in `/tmp/spike-phone-header`. `JSON.stringify("\u001b[31mRED\u001b[0m\r\n")` is 28 bytes for 14 characters, and 10000 ESC characters are 60002 bytes of JSON. So run output must be measured as JSON, not as text. serde writes the same `\u001b` form (spike S3 printed `"\u001b[31m"`).
- S2, the run owner's output offsets: read `ScriptRunOwner.appendOutput` and `flushPending` (`apps/desktop/electron/project-runs/script-run-owner.ts`). `appendOutput` raises the in-memory `end` at once but sends the chunk up to 50 ms later, with `start` at the end before the batch. So `output()` can return an `end` that already includes text of a chunk not yet sent. The watcher therefore keeps `sent` and slices chunks (decision 4). Offsets are JavaScript string lengths on both sides, so slicing at `sent` stays on a boundary between appended strings.
- S3, version gating and unknown fields: a scratch crate in `/tmp/spike-phone-header/serde` that depends on the current `pi-remote-protocol` (`cargo run`). A `Project` JSON with `offers_run` and `offers_remove_worktree` decodes with those fields ignored, and a `command_result` with `run` decodes. A `run_output` message does not decode (`is_ok()` false). So a version 4 peer ignores the new fields, and the new messages need version 5. The remote-protocol spec already says a frame that does not decode closes the session.
- S4, the exact JSON: a scratch crate in `/tmp/spike-phone-header/json` with the same serde attributes as decision 1. It printed the strings listed in decision 1 and parsed each back to an equal value.
- S5, the relay's rate limit: read `apps/relay/src/limits.ts` and `worker.ts`. Every client, the desktop too, has a token bucket of 100 refilled at 50 a second; an empty bucket closes the socket with 4429 "rate limited". This is why run output is paced (decision 4).
- S6, the desktop's action errors: read `withError` (`app-store.ts`), `recordActionError` and `withActionErrorScope` (`apps/desktop/electron/application/action-error-scope.ts`). Store actions record errors and return state instead of throwing, and the scope returns `{ ...state, actionError }`. So the phone handler reads `actionError` (decision 3).
- S7, the window queue with no window: read `WindowOwner.runStateAction` and `beginAction` (`apps/desktop/electron/windows/window-owner.ts`). With no window, the action is queued, no view is applied, and the state is returned unprojected.
- S8, scripts are primary only: `AppStore.primaryWorkspace` throws "Scripts can only run in a project folder: <id>" for a worktree, and the sidebar shows the Run button only for `workspace.kind === "primary"`.
- S9, Remove worktree's condition: `linkedWorktreeByWorkspaceId` (`apps/desktop/src/app/workspace-context.ts`) maps a worktree record's `linkedWorkspaceId` to the record; sidebar folders are primary projects plus orphan worktrees (`listFolders`, `apps/desktop/contracts/thread-groups.ts`).
- S10, base branch: `origin/jk` still has `SUPPORTED_VERSIONS` max 4 and has merged push notifications (TASK-360.12), which add events and model fields to the core. The implementer merges `jk` first.
- S11, `UserDefaults` needs no entitlement: a throwaway Swift file in `/tmp/spike-phone-header/prefs` saves `Data("{\"folded\":[\"P1\"]}".utf8)` under `pi.prefs` with `UserDefaults.standard`, reads it back with `data(forKey:)` and removes it. Built with `xcrun --sdk iphonesimulator swiftc -target arm64-apple-ios17.0-simulator -swift-version 6 -warnings-as-errors` (Xcode 27.0, iPhoneSimulator27.0 SDK): exit 0, and `codesign -d --entitlements -` shows no entitlements in the binary. The same file built for the Mac host and run printed `round trip equal: true {"folded":["P1"]}` and `after remove: true`. The app's `Pi.entitlements` (on `jk`) holds only `aps-environment` and the App Attest environment, and nothing in the app uses `UserDefaults` yet, so no entitlement or Info.plist key is added. The spike missed the privacy manifest: Apple lists `UserDefaults` as a required-reason API, so `Pi/PrivacyInfo.xcprivacy` must declare `NSPrivacyAccessedAPICategoryUserDefaults` with `CA92.1` (app-only preferences) or App Store Connect refuses the upload (review fix round 1, finding 1). The spike did not run on a device or simulator, per the epic rule; persistence across launches on the phone is the user's TestFlight check.

## Risks / Trade-offs

- A noisy script can make the phone drop output between two paced messages (a `replace` with the end). The phone keeps only 64 KiB anyway, so the newest output always shows.
- The Run menu's running marks are read when the menu opens; a run that ends while the menu is open still shows Show and Stop. Stop then does nothing harmful, and Show shows the ended run.
- A phone action error also sets the desktop's `lastError`, as any store action does.
- Pull request #206 changes `envelope.rs`; whichever merges second resolves the conflict. This change takes the next version after `jk`'s highest.
