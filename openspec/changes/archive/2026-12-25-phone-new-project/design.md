## Context

The desktop New project form (TASK-347.2, merged) calls `createNewProject(host, { baseFolder, name, description })` in `apps/desktop/electron/workspace/new-project.ts`. That function checks the name, makes the folder with `ensureEmptyFolder`, runs `git init`, adds the project with `addWorkspace`, stores the base folder with `host.setNewProjectBaseFolder`, and starts a local thread with `beginThreadStart`. It returns the thread's `SessionRef`. `AppStore.createProject` wraps it and then shows the thread in the window (`showThreadStart`). The store owns it as `this.workspaceOwner.createProject(input)`.

The form's default base folder is `AppStore.getNewProjectDefaultBaseFolder(homeDir)`: `state.newProjectBaseFolder` when set, else `defaultNewProjectBaseFolder(primaryProjectPaths, homeDir)`.

The phone New thread flow (TASK-360.11) is the model for this change:

- Protocol: `start_thread`, answered by `command_result` with `thread`.
- Desktop: `handlePhoneStart` in `apps/desktop/electron/remote/phone-start.ts`, with a module-level `answers` map so that a repeated retry id (`/^s-[A-Za-z0-9_-]{22}$/`) gets the first answer. `PhoneView.receive` routes the message. `main.ts` wires `store.startThreadFromPhone`, which starts the thread without selecting it in a window.
- Core: `Model.starting: Option<PendingStart>` holds the one pending start with its `Message`. `on_start_id` fills in the id, `send_start` sends it, `connection.rs` sends it again on the next session, `give_up_start` ends it with `NOT_CONFIRMED`, and the `CommandResult` arm in `handle_message` opens the thread or shows the error.
- iOS: `apps/ios/Pi/Views/NewThreadSheet.swift`. It closes when `core.view.thread` becomes non-nil.

`jk` is at protocol version 10 (backlog messages, `BACKLOG_SINCE_VERSION`). This worktree's base still has 9, so the implementer merges `origin/jk` first.

## Goals / Non-Goals

Goals (user decisions from discuss):

- A "New project..." row at the end of the project list in the phone New thread sheet, accent color, folder-plus icon. New thread stays one tap.
- A form with Location, Name (with "Creates `<full path>`") and "What do you want to build?". Location is picked only from suggested base folders: the remembered default (preselected), and the parent folders of existing projects, each with a hint of which projects it holds.
- Create runs the same desktop path as the desktop form. The new project reaches the phone's project list and the desktop sidebar. The phone opens the bootstrap thread.
- A refusal shows the desktop's error under the form after Create, keeps the form filled and creates nothing. One create pending at a time.

Non-Goals:

- Any change to the desktop New project form or `createNewProject`.
- Any change to the phone New thread flow.
- A live target check while typing (the user's explicit choice).
- A typed path or a remote folder browser.
- New project in the phone demo. The demo host keeps no folders; the row does not show in the demo.
- A list of several recent base folders. The desktop stores only one remembered base folder (`newProjectBaseFolder`, spike S4). That folder is the "recent" one and comes first.
- Checking on the desktop that the base folder is one of the suggested ones. A paired phone can already run any command through a thread, so it adds no protection.

## Decisions

### 1. Protocol version 11 and three messages

An older desktop drops the session on a frame it cannot decode. So the phone sends the new messages only to a desktop of version 11 or higher.

`crates/pi-remote-protocol/src/lib.rs`:

- `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 11 }`.
- New `pub const NEW_PROJECT_SINCE_VERSION: u16 = 11;` with the doc comment "The first protocol version that has the New project messages."

`crates/pi-remote-protocol/src/envelope.rs`:

- A new projection type, exported from `lib.rs`:

  ```rust
  /// A base folder the New project form suggests.
  #[typeshare]
  #[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
  pub struct BaseFolder {
      /// The absolute path of the folder.
      pub path: String,
      /// The names of up to three projects in the folder, in project list order.
      #[serde(default, skip_serializing_if = "Vec::is_empty")]
      pub projects: Vec<String>,
      /// How many projects the folder holds.
      #[serde(default, skip_serializing_if = "is_zero")]
      pub project_count: u32,
  }
  ```

  The crate has no `is_zero` helper today; it has only `is_false` (`envelope.rs` line 184, on this base and on `origin/jk`). Add `fn is_zero(value: &u32) -> bool { *value == 0 }` right after `is_false`.

- New `Message` variants, after the backlog variants:

  ```rust
  /// Asks for the New project form's suggested base folders. Needs protocol version 11.
  NewProjectOptionsRequest,
  /// The suggested base folders; the first is the default. Needs protocol version 11.
  NewProjectOptions {
      /// The folders, default first.
      #[serde(default, skip_serializing_if = "Vec::is_empty")]
      folders: Vec<BaseFolder>,
  },
  /// Creates a project like the desktop New project form; answered by `command_result`. Needs protocol version 11.
  CreateProject {
      /// The id that ties the result to the command.
      id: String,
      /// The base folder.
      base_folder: String,
      /// The folder name.
      name: String,
      /// What the user wants to build: the first message of the bootstrap thread.
      text: String,
  },
  ```

The JSON of the four messages of the protocol scenario (spike S1):

```json
{"type":"new_project_options_request"}
{"type":"new_project_options","content":{"folders":[{"path":"/Users/a/Projects","projects":["pi-gui","site"],"project_count":2},{"path":"/Users/a/work"}]}}
{"type":"new_project_options","content":{}}
{"type":"create_project","content":{"id":"s-x","base_folder":"/Users/a/Projects","name":"my-app","text":"A todo app"}}
```

The test file is `crates/pi-remote-protocol/tests/new_project.rs`, test `new_project_messages_have_the_documented_json`. It builds each message, asserts `serde_json::to_string` equals the string above, and that parsing the string gives an equal value.

Regenerate the TypeScript and Swift files with the crate's generator. In `README.md`, add "Version 11 adds the New project messages: `new_project_options_request`, `new_project_options` and `create_project`." after the version 10 sentence, and keep the version range sentence in step with `SUPPORTED_VERSIONS`.

Tests whose numbers follow the supported range move up by one, as the version 9 and 10 changes did: `ending_answers_stop_retrying` in `crates/pi-remote-core/tests/pairing.rs` and the range texts in `crates/pi-remote-core/tests/screen.rs`. Their scenario texts do not name these numbers. If `jk` takes 11 first, use the next free number everywhere in this change and tell the lead.

### 2. Desktop: the suggested base folders

New exported function in `apps/desktop/electron/remote/phone-start.ts`:

```ts
export const MAX_SUGGESTED_FOLDERS = 20;
export const MAX_FOLDER_PROJECT_NAMES = 3;

/** The New project form's suggested base folders: the desktop form's default first, then the other parent folders of projects. */
export function newProjectOptionsMessage(state: DesktopAppState, homeDir: string): Message
```

Steps:

1. `primary` = `state.workspaces.filter((w) => w.kind === "primary")`, in that order. This is the same list `getNewProjectDefaultBaseFolder` uses.
2. `first` = `state.newProjectBaseFolder || defaultNewProjectBaseFolder(primary.map((w) => w.path), homeDir)`. Import `defaultNewProjectBaseFolder` from `../workspace/new-project`.
3. `paths` = `[first, ...primary.map((w) => dirname(w.path))]` with duplicates removed, keeping the first place. Keep at most `MAX_SUGGESTED_FOLDERS`.
4. For each path: `held` = the `primary` entries whose `dirname(path)` equals it. The folder is `{ path, projects: held.slice(0, MAX_FOLDER_PROJECT_NAMES).map((w) => cutChars(w.name, MODEL_LABEL_MAX_CHARS)), project_count: held.length }`, with `projects` left out when empty and `project_count` left out when 0.
5. Build `{ type: "new_project_options", content: { folders } }` (leave out `folders` when empty). While `messageBytes(message) > MAX_PLAINTEXT_BYTES` and there is more than one folder, drop the last folder.

`PhoneView.receive` gets:

```ts
case "new_project_options_request":
  this.host.send(newProjectOptionsMessage(this.host.snapshot(), homedir()));
  return;
```

with `import { homedir } from "node:os";`.

The unit test is `apps/desktop/tests/unit/phone-new-project.spec.ts`, test "the options list the default base folder first and then the other parent folders". It calls `newProjectOptionsMessage` with states built from `createEmptyDesktopAppState()` and `WorkspaceRecord`s whose `name` is the folder's last path part, and the home folder `/home/u`. The worktree record has `kind: "worktree"`.

### 3. Desktop: the phone create command

`apps/desktop/electron/ipc/request-validation.ts`:

```ts
export interface PhoneCreateProjectInput {
  readonly id: string;
  readonly base_folder: string;
  readonly name: string;
  readonly text: string;
}

export function expectPhoneCreateProject(value: unknown): PhoneCreateProjectInput
```

It reads the record "create_project". `id` must be a non-empty string. `base_folder` must be a non-empty string, else a `TypeError`. When `!path.isAbsolute(base_folder)` it throws `new TypeError("Pick a suggested location.")`. `name` and `text` must be strings (`expectString`). Use the existing helpers.

`apps/desktop/electron/remote/phone-start.ts`:

```ts
export interface PhoneCreateHost {
  createProject(input: CreateProjectInput): Promise<SessionRef>;
}

/** Checks one `create_project`, then runs the desktop New project create. */
export function handlePhoneCreateProject(
  raw: unknown,
  host: PhoneCreateHost,
): Message | Promise<Message> | undefined
```

It follows `handlePhoneStart`:

1. Read `id` the same way. Return `undefined` for a missing, empty or too long id (`MAX_COMMAND_ID_CHARS`).
2. If the id matches `RETRY_START_ID` and `answers` has it, return that answer. Use the same module-level `answers` map and `MAX_REMEMBERED_STARTS` trim as `handlePhoneStart`. A start id and a create id never collide, because each comes from 16 random bytes.
3. `expectPhoneCreateProject(raw)`; on a `TypeError` return `commandResult(id, error.message)`, else `commandResult(id, "Invalid create")`.
4. `host.createProject({ baseFolder: base_folder, name, description: text })`. On success return `commandResult(id, undefined, { thread: sessionKey(ref) })`. On failure log `console.error("[phone] create failed", error)` and return `commandResult(id, error instanceof Error ? error.message : "The project was not created.")`.
5. Store the promise in `answers` for a retry id, as `handlePhoneStart` does.

`PhoneViewHost` gets `readonly create: PhoneCreateHost;`. `PhoneView.receive` gets a `case "create_project":` that calls `this.answer(handlePhoneCreateProject(message.content, this.host.create))`. Add a `create` stub to every existing `PhoneViewHost` in the unit tests so they compile (`phone-start.spec.ts` `phoneRig`, `phone-fake-host.ts` users).

The seam that makes the wiring testable, in `phone-start.ts`:

```ts
/** The phone's create host over a workspace owner: the desktop New project create, with no window step. */
export function createPhoneCreateHost(owner: Pick<WorkspaceOwner, "createProject">): PhoneCreateHost {
  return { createProject: (input) => owner.createProject(input) };
}
```

`apps/desktop/electron/application/app-store.ts`:

```ts
/** The phone's New project host, over this store's workspace owner. */
phoneCreateHost(): PhoneCreateHost {
  return createPhoneCreateHost(this.workspaceOwner);
}
```

`apps/desktop/electron/main.ts`, in the `PhoneView` host: `create: store.phoneCreateHost(),`.

`WorkspaceOwner.createProject` is `createNewProject(store, input)`, the same function the desktop form reaches through `AppStore.createProject`. The phone path leaves out the `showThreadStart` call that `AppStore.createProject` adds, like `startThreadFromPhone`. This change makes no promise about what the desktop window shows after a phone create, and no scenario checks it.

The unit tests in `phone-new-project.spec.ts`:

- "a phone create calls the desktop create once and answers with the thread id": a `PhoneView` built like `phoneRig` in `phone-start.spec.ts`, with a `create.createProject` that records its input, waits on a gate and returns `{ workspaceId: "P9", sessionId: "s1" }`. Send the message twice before releasing the gate, then once more after the answers.
- "a phone create makes the repo, adds the project and starts the bootstrap thread": a `PhoneView` (built like `phoneRig`) whose `create` is `createPhoneCreateHost(createWorkspaceOwner(fake as unknown as WorkspaceOwnerHost))`, as `tests/unit/workflow-archive.spec.ts` builds a workspace owner over a fake store. `fake` holds a full `DesktopAppState` (from `createEmptyDesktopAppState()`), and `snapshot()` of the view returns it. The fake has:
  - `initialize`: resolves.
  - `workspaceState()` and `emit()`: the state.
  - `withErrorHandling(fn)`: `fn()`.
  - `driver.syncWorkspace(path)`: records the path, adds a `WorkspaceRecord` with id "P9", `name` the last path part, `path` the `realpath` of the path, `kind: "primary"`, `isGitRepository: true`, and no sessions, appends "P9" to `workspaceOrder`, and returns `{ workspace: { workspaceId: "P9", path }, sessions: [] }`.
  - `refreshState()`: the state.
  - `workspaceRefFromState(id)`: `{ workspaceId: id, path }` of the record with that id.
  - `setNewProjectBaseFolder(path)`: records the path and sets `state.newProjectBaseFolder`.
  - `putThreadStart(record)`: records the record and puts it in `state.threadStarts` (replacing one with the same id).
  - Every other method a no-op that resolves; a `Proxy` over the fake object supplies them (spike S7). The background part of `beginThreadStart` may fail on the fake; the test does not wait for it and does not check it.
  The test asserts the first recorded thread start, the answer, and `projectThreads(state)`. It reads `<tmp>/my-app/.git` with `fs.stat`.
- "a non-empty folder, a bad name, a too-long name and a relative folder are refused and nothing is left behind" (renamed in review fix round 1): `handlePhoneCreateProject` with `createProject: (input) => createNewProject({} as WorkspaceOwnerHost, input)` on a fresh `fs.mkdtemp` folder. Every refusal in this test happens before `createNewProject` touches the host (spike S3). For the "create is not called" cases use a second host that records calls.

### 4. Core: the New project part

`crates/pi-remote-core/src/app.rs`, `Model` gets:

```rust
/// The suggested base folders of the New project form, once the desktop sent them.
pub(crate) new_project_folders: Vec<BaseFolder>,
/// Why the last create failed.
pub(crate) new_project_error: Option<String>,
```

`effects.rs`, `Event` gets:

```rust
/// The user opened the New project form.
OpenNewProject,
/// The user pressed Create on the New project form.
CreateProject {
    /// The base folder.
    base_folder: String,
    /// The folder name.
    name: String,
    /// What the user wants to build.
    text: String,
},
```

`view.rs` gets, and `ViewModel` gets `pub new_project: NewProjectView`:

```rust
/// A suggested base folder of the New project form.
pub struct BaseFolderView {
    /// The absolute path.
    pub path: String,
    /// Which projects the folder holds, for example "Has one and two".
    pub hint: Option<String>,
    /// Whether the form chooses this folder first.
    pub is_default: bool,
}

/// The New project part of the view.
pub struct NewProjectView {
    /// Whether New project is possible now.
    pub available: bool,
    /// The suggested base folders, default first.
    pub folders: Vec<BaseFolderView>,
    /// Whether a create or a thread start waits for the desktop's answer.
    pub pending: bool,
    /// Why the last create failed.
    pub error: Option<String>,
}
```

with the same derives as `NewThreadView`.

Rules:

- `fn can_create_project(&self) -> bool`: `self.state == ConnectionView::Online && !self.stale() && self.peer_version >= Some(NEW_PROJECT_SINCE_VERSION)`. It is false in the demo.
- The hint, from a `BaseFolder` with names `n` and count `c`: none when `n` is empty; "Has a" for one name; "Has a and b" for two; "Has a, b and c" for three; "Has a, b, c and K more" when `c` is larger than the number of names, with `K = c - n.len()`. Use the same "and K more" ending for one or two names when `c` is larger.
- `is_default` is true for the first folder only.
- `OpenNewProject`: when `can_create_project()`, transmit `Message::NewProjectOptionsRequest` (ignore a send error, like `ask_new_thread_options`). Else do nothing.
- `Message::NewProjectOptions { folders }` replaces `new_project_folders`.
- `CreateProject`: do nothing when `!can_create_project()`, when `self.starting.is_some()`, or when `name.trim()` is empty. Else set `new_project_error = None` and `self.starting = Some(PendingStart { id: None, message: Message::CreateProject { id: String::new(), base_folder, name, text } })`, then request 16 random bytes with `Event::StartId`, as `start_thread` does.
- `on_start_id`: also fill in the id of a `Message::CreateProject`. A create has no attachments, so it goes straight to `send_start`.
- One helper replaces the direct writes of the start error: `fn fail_start(&mut self, error: String)`. It takes `self.starting` and writes the error to `new_project_error` when the taken message is `Message::CreateProject`, else to `start_error`. Use it in `give_up_start`, in the `CommandResult` refusal (the default text for a create is "The desktop refused to create the project."), in `on_start_id`'s bad-bytes case, and in `send_start`'s `TooLarge` case.
- Reconnect (`connection.rs`, where a pending start is sent again): a pending `CreateProject` is sent again only when `session_version >= NEW_PROJECT_SINCE_VERSION`; else call `give_up_start`. `session_end` keeps its `START_RETRY_SINCE_VERSION` rule, which version 11 meets.
- The `CommandResult` arm needs no other change: `(true, Some(thread)) => self.open_thread(thread)` already opens the bootstrap thread.

The tests are in `crates/pi-remote-core/tests/new_project.rs` and follow `tests/new_thread.rs` (`paired_online`, `snapshot`, `project`, the fake desktop's versions, and the shell's random bytes).

### 5. iOS: the row and the form

`apps/ios/Pi/Theme/Theme.swift`: `static let newProject = "folder.badge.plus"` in `Theme.Icon`.

`apps/ios/Pi/Views/NewThreadSheet.swift`:

- `@State private var creatingProject = false`.
- When `creatingProject` is true, the `NavigationStack` shows `NewProjectForm(core: core, back: { creatingProject = false })` instead of the New thread content, with the title "New project".
- In `projectList`, after the `ForEach`, inside `if core.view.newProject.available`, a row: `Image(systemName: Theme.Icon.newProject)` and `Text("New project...")`, both `.foregroundStyle(Theme.Palette.accent)`, the same height and tap shape as a project row, identifier `new-thread-new-project`. Its tap sets `creatingProject = true` and sends `core.send(.openNewProject)`.

New `apps/ios/Pi/Views/NewProjectForm.swift`:

- `@State` for `baseFolder: String?`, `name`, `text`. On appear and when `newProject.folders` changes, set `baseFolder` to the default folder's path when `baseFolder` is nil or not in the list.
- Section "Location": one row per folder, like the project rows: the path (one line, middle truncation), the hint under it in `Theme.Font.meta`, and the `Theme.Icon.chosen` checkmark on the chosen one. Tapping chooses it. While the list is empty, a `ProgressView`.
- Section "Name": a `TextField` with no autocapitalization and no autocorrection. Under it, when the trimmed name is not empty and a folder is chosen, the line `"Creates \(baseFolder)/\(trimmed name)"` in `Theme.Font.meta`.
- "What do you want to build?": a multi-line `TextField` like the New thread field.
- The error: `if let error = newProject.error { Text(verbatim: error) ... }` in `Theme.Palette.error`, identifier `new-project-error`, under the fields.
- Toolbar: a back button "Back" that calls `back`, and "Create" (a `ProgressView` while `newProject.pending`). Create is disabled while the trimmed name is empty, no folder is chosen, `!newProject.available` or `newProject.pending`. It sends `core.send(.createProject(baseFolder: baseFolder, name: name, text: text))`. The form keeps its text after a refusal.
- The sheet's existing `onChange(of: core.view.thread != nil)` closes the sheet when the bootstrap thread opens.

The check `apps/ios/scripts/new-project-sheet.test.mjs` has one test named "new project sheet: the row and the form are wired to the core". It reads the three Swift files and asserts what the ios-app scenario lists, with regular expressions that ignore whitespace. It also asserts that `NewProjectForm.swift` has no assignment that clears the fields (no line that matches `\b(name|text|baseFolder)\s*=\s*(""|nil\b)` and does not contain `var `; the `@State` declarations such as `@State private var name = ""` are the only allowed matches), so a refusal keeps the form filled. It runs the same assertions on a copy of `NewThreadSheet.swift` with the row's text removed, on a copy of `NewProjectForm.swift` with `newProject.error` removed, and on a copy of `NewProjectForm.swift` with `name = ""` added after the `.createProject` send, and expects all three to fail. `node apps/ios/scripts/ios.mjs build` regenerates the core's Swift types and compiles the app, so the new `Event` cases and the `newProject` view must exist.

## Spikes

- S1, serde JSON. A throwaway crate in `/tmp/spike-np` with the same `#[serde(tag = "type", content = "content", rename_all = "snake_case")]` shape printed the JSON of decision 1 and parsed every line back equal. A struct variant with no fields gives `"content":{}`, so the request is a unit variant instead; `jk` already has the unit variant `BacklogProjectsRequest`, so `typeshare` accepts it.
- S2, protocol version. `origin/jk` has `SUPPORTED_VERSIONS` max 10 (`BACKLOG_SINCE_VERSION`). The open pull requests that touch the protocol have lower maxima. So 11 is the next free number today.
- S3, refusal before any change (code reading of `createNewProject`). The name check runs first and throws "Enter a folder name, not a path." for an empty name, "." , ".." or a name with a slash. Then `ensureEmptyFolder` runs: `mkdir` of the parent (it exists), `mkdir` of the target (EEXIST is ignored), `readdir`, and it throws "`<path>` already exists and is not empty." for a non-empty folder. Neither touches the host, so a `{}` host is safe in the refusal test, and nothing on disk changes.
- S4, the remembered base folder. `state.newProjectBaseFolder` is one string, set by `setNewProjectBaseFolder` and persisted in the UI state (`app-store-persistence.ts`). There is no list of recent base folders.
- S5, the new project reaches the phone. The existing `desktop-new-project` scenario "A paired phone sees the new project" proves that `addWorkspace` puts it in the projection. The phone view accepts `subscribe` to a thread start id (`state.threadStarts`), so the phone can open the bootstrap thread before its session file exists.
- S7, the phone success path over a fake store. A script in `/tmp/spike-np-desk`, bundled with esbuild from the primary checkout's sources (same `createNewProject`, `addWorkspace` and `beginThreadStart` as this base), ran `createWorkspaceOwner(fake).createProject({ baseFolder: <tmp>, name: "my-app", description: "A todo app" })` with the fake of decision 3 (other methods supplied by a `Proxy` that returns a resolving no-op). It printed: `.git` is a folder; one thread start with environment `local`, root "P9" and prompt "A todo app"; the remembered base folder set to the given `<tmp>`; the ref `P9:<uuid>` equal to the start's id; and `projectThreads(state)` listed the project "my-app" and that thread. The background part of `beginThreadStart` did not crash the process.
- S8, the field-clearing regex. `/tmp/spike-np-regex.mjs` tests `/\b(name|text|baseFolder)\s*=\s*(""|nil\b)/` with the rule "matches and the line has no `var `". It flags `name = ""`, `        text = nil`, `baseFolder = nil` and `name=""`. It does not flag `@State private var name = ""`, `@State private var text = ""`, `@State private var baseFolder: String? = nil`, `baseFolder = folder.path`, `name == ""`, `text = nilValue` or `filename = ""`. The script exits 0. The earlier regex with a trailing `\b` after `""` did not match `name = ""`, so it was wrong.
- S9, removing the parents a create made. `/tmp/spike-np-mkdir.mjs` made `<root>/Projects/deep` with `mkdir(..., { recursive: true })`, which returned `<root>/Projects`; a second call returned `undefined`. `mkdir` of a 300-character name under it failed with `ENAMETOOLONG`. Then `rmdir` from `<root>/Projects/deep` up to the returned folder removed both, and `<root>` stayed.
- S10, a recursive `mkdir` that fails part way. `/tmp/spike-np-mkdir2.mjs`: for `<root>/partial/<300 x>/Projects/my-app`, `mkdir(..., { recursive: true })` threw `ENAMETOOLONG` and left `<root>/partial`. Listing the missing parents first gave `partial` and the two deeper paths. Removing them deepest first, with errors ignored, left `<root>` empty. For `fresh/Projects` with a 300-character name it removed `fresh/Projects` and `fresh`. For a valid path nothing failed, so nothing was removed.
- S6, the phone path needs no window. `startThreadFromPhone` returns the ref of `beginThreadStart` and calls no window code. `AppStore.createProject` adds `showThreadStart`; `createPhoneCreateHost` calls the workspace owner directly and so leaves it out, like `startThreadFromPhone`.

## Review bar

The checks prove:

- The protocol JSON of the new messages and the version constants.
- The desktop's suggested folders: order, default rule, worktrees left out, name and count fields.
- The desktop's create handler: it passes the phone's fields to the create, answers with the thread id, answers a repeated id once, and refuses bad messages. The refusal test runs the real `createNewProject` against a temp folder, so the error texts and "nothing created" are real.
- The phone core: the New project part, the hint text, version and demo gating, the one create command, opening the thread, the refusal error, and the resend or give-up after a connection loss.
- The iOS sources contain the row and the form wired to the core events and view, and the app builds.

They leave out, as accepted risks:

- The one-line `AppStore.phoneCreateHost()` and the `main.ts` line that passes it are not run by a test; the type check covers them. The success test runs everything below them: the handler, `createPhoneCreateHost`, the workspace owner, and the real `createNewProject` with a real `git init`, over a fake store.
- The fake store does not run a real session. That the thread start's prompt reaches the model as the first message is existing `beginThreadStart` behavior, covered by the desktop New project scenario "Create starts a local thread in a new git repo".
- iOS layout, colors, the icon's look, taps and keyboard behavior are not verified. The user checks them on TestFlight.
- Answering the bootstrap agent's interview cards on the phone is existing behavior and gets no new check.
