## Context

The phone mirrors the desktop and sends checked commands (`apps/desktop/electron/remote/phone-commands.ts`). It cannot start a thread. The desktop New thread screen builds a `StartThreadInput` in `useNewThreadController` (`apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`) and calls `api.startThread`. Main runs it in `startThread` (`apps/desktop/electron/workspace/app-store-worktree.ts`): it creates the worktree and session through `createThreadSession` (which rolls the worktree back on failure), selects the new thread in the window, sends the prompt and starts the auto title.

Today the phone projection lists only projects that have a listed thread (`projectThreads` in `apps/desktop/electron/remote/phone-projection.ts`). It does not say what the New thread screen offers for a project, and it carries no project icon. The desktop draws a project's stored icon with `WorkspaceProjectIcon` next to a folder symbol, and the folder symbol is the fallback when there is no icon or it fails.

TASK-360.34 (pull request #192, open) raises the protocol to version 3 for uploads.

## Goals / Non-Goals

Goals:

- From the phone: pick a project, choose Local or Worktree, choose Spec or Plan, type the first message, send. The thread starts on the desktop with the input the desktop New thread screen would build.
- The phone opens the new thread once it has started. A refused start shows the desktop's error and creates nothing.
- The phone offers exactly what the desktop offers per project. The desktop decides and projects it; the phone does not guess.
- The project picker and the thread list's project headers show each project's icon, with the folder symbol as fallback (user decision, 2026-12-18).
- A phone start keeps every desktop window where it is (user decision, 2026-12-18).

Non-Goals:

- Model, thinking or attachment pickers for a new thread.
- Changes to the desktop New thread screen.
- The "Sent from phone" mark on a phone-started thread's first message.
- Selecting the new thread in the desktop window (the user chose to keep the window where it is).

## Decisions

### 1. Protocol version 4

A new envelope variant needs a new protocol version (crate `README.md`, "How the envelope grows"). A version 2 or 3 desktop cannot decode `start_thread` or a `project_icon` source, and a frame that does not decode closes the session. So the phone sends them only on version 4 or higher.

In `crates/pi-remote-protocol/src/lib.rs`:

- `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 4 }`.
- New constant `pub const NEW_THREAD_SINCE_VERSION: u16 = 4;` with the doc comment "The first protocol version that has `start_thread` and project icons."

These numbers assume that pull request #192 (version 3) is merged into `jk` first. The implementer merges `jk` before starting (task 0.1). If #192 is still open then, the implementer stops and tells the lead. Whichever of the two merges second takes the higher number.

In `crates/pi-remote-protocol/src/envelope.rs`:

```rust
/// Where a new thread runs.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum StartEnvironment { Local, Worktree }

/// The kind of task a new thread starts.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum StartKind { Spec, Plan }
```

- `Message::StartThread { id: String, project: String, environment: StartEnvironment, kind: StartKind, text: String }`, doc "Starts a new thread. Needs protocol version 4."
- `Message::CommandResult` gets `#[serde(default, skip_serializing_if = "Option::is_none")] thread: Option<String>`, doc "The thread a start created."
- `Project` gets `#[serde(default, skip_serializing_if = "is_false")] offers_worktree: bool`, `#[serde(default, skip_serializing_if = "is_false")] offers_task_kind: bool` and `#[serde(default, skip_serializing_if = "Option::is_none")] icon: Option<String>`.
- `ImageSource::ProjectIcon { project: String, icon: String }`, doc "A project's icon. Needs protocol version 4."

Export the two new enums from `lib.rs`. Regenerate the TypeScript and Swift files. Update `README.md`: the version list, the messages list, "Version 4 adds `start_thread`, `command_result.thread`, the project fields and `project_icon`", and that a `project_icon` request uses the thread "".

### 2. One New thread input builder, shared by the window and the phone

The window's input rules move to the contracts folder, which both main and the renderer import. Main cannot import from `src/`.

- Move `applyModelSettings` and `getEffectiveModelRuntime` from `apps/desktop/src/features/settings/model-settings.ts` to a new file `apps/desktop/contracts/model-runtime.ts`, unchanged. Update every importer (`src/app/App.tsx`, `src/app/secondary-surfaces.tsx`, `src/features/threads/hooks/use-new-thread-controller.tsx`, and `model-settings.ts` itself if it uses them). No re-export.
- Move `showsTaskKindChoice` and `TaskKind` from `apps/desktop/src/features/threads/task-kind-choice.ts` to a new file `apps/desktop/contracts/new-thread.ts`, unchanged. Delete the old file. Update the controller and `apps/desktop/tests/unit/task-kind-choice.spec.ts`.
- In `contracts/new-thread.ts`, add:

```ts
/** The workspace's default model when it is enabled, and its default thinking level. */
export function newThreadDefaults(runtime: RuntimeSnapshot | undefined): {
  readonly provider?: string;
  readonly modelId?: string;
  readonly thinkingLevel?: string;
};

/** The input the New thread screen starts a thread with. */
export function newThreadStartInput(choice: {
  readonly rootWorkspaceId: string;
  readonly environment: NewThreadEnvironment;
  readonly prompt: string;
  readonly attachments: readonly ComposerAttachment[];
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly thinkingLevel: string | undefined;
  /** Remembered defaults, edits and picker flags, already merged. */
  readonly flags: ExtensionFlagValues;
  /** True when the Spec / Plan choice is shown and Plan is chosen. */
  readonly plan: boolean;
}): StartThreadInput;
```

`newThreadDefaults`: the default model counts as enabled when `runtime.models` has a model with `available` true, `scope !== "off"`, and the default provider and model id. This is the same filter as `buildModelOptions`. `thinkingLevel` is `runtime.settings.defaultThinkingLevel`. Leave out undefined keys.

`newThreadStartInput` returns `{ rootWorkspaceId, environment, prompt, attachments, provider, modelId, thinkingLevel, ...(flags non-empty ? { extensionFlags } : {}) }`, where `extensionFlags` is `plan ? { ...flags, [TASK_KIND_FLAG]: "plan" } : flags`. This is the controller's current code.

- In `useNewThreadController`: compute `defaultEnabled`, `resolvedProvider`, `resolvedModelId` and `resolvedThinkingLevel` from `newThreadDefaults(runtime)` (a picked `provider`, `modelId` or `thinkingLevel` still wins). Build `input` with `newThreadStartInput({ ..., flags: { ...extensionFlags, ...pickerFlags({ modelId, thinkingLevel }) }, plan: taskKindChoiceShown && taskKind === "plan" })`. `deriveModelOnboardingState` and everything else stay as they are.

### 3. Projection: every project, its offers and its icon

In `projectThreads`:

- `projects` becomes every folder of `model.folders`, in order, built once before the thread loop. The byte budget (`LIST_BUDGET_BYTES`) still counts projects and threads together; threads stop when the budget is reached.
- For each folder: `offers_worktree: true` when `folder.isGitRepository`; `offers_task_kind: true` when `showsTaskKindChoice({ environment: "worktree", usesOpenSpec: folder.usesOpenSpec, runtime: getEffectiveModelRuntime(state, folder) })`; `icon` set to `iconVersionFromUrl(folder.iconUrl)` when the folder has an `iconUrl`. Leave false and undefined fields out.
- New in `apps/desktop/contracts/workspace-icon.ts`: `export function iconVersionFromUrl(url: string): string | undefined`. It returns the `v` query parameter of a `pi-workspace-icon:` URL, or undefined.

The runtime decides `offers_task_kind`. A project whose runtime is not loaded yet gets no Spec / Plan offer. The window shows no choice then either. The offer arrives with the next push once the runtime loads.

### 4. Start handler and the store path

New file `apps/desktop/electron/remote/phone-start.ts`:

```ts
export interface PhoneStartHost {
  snapshot(): DesktopAppState;
  startThread(input: StartThreadInput): Promise<SessionRef>;
}
export function handlePhoneStart(
  raw: unknown,
  host: PhoneStartHost,
): Message | Promise<Message> | undefined;
```

Steps, stop at the first failure:

1. Take `id` like `handlePhoneCommand`: no answer when it is not a string of 1 to 128 characters.
2. `expectPhoneStartThread(raw)` (new, in `apps/desktop/electron/ipc/request-validation.ts`). It checks a record with `id` (string), `project` (non-empty string), `environment` (`"local"` or `"worktree"`), `kind` (`"spec"` or `"plan"`) and `text` (string). A `TypeError` becomes `ok` false with its message.
3. Find the folder with `id === project` in `buildThreadSidebarModel(state).folders`. None: "Unknown project".
4. `text.trim() === ""`: "The message is empty".
5. `/^[/!]/.test(text.trimStart())`: "Commands cannot be sent from the phone".
6. `environment === "worktree"` and the folder is not a git repository: "This project is not a git repository, so it has no worktree".
7. `kind === "plan"` and not (`environment === "worktree"` and `showsTaskKindChoice` for the folder): "Plan is offered only for a worktree thread of an OpenSpec project with the lifecycle on".
8. Build the input: `runtime = getEffectiveModelRuntime(state, folder)`, `newThreadStartInput({ rootWorkspaceId: folder.id, environment, prompt: text, attachments: [], ...newThreadDefaults(runtime), flags: state.extensionFlagsByWorkspace[folder.id] ?? {}, plan: kind === "plan" })`. Pass `provider`, `modelId` and `thinkingLevel` as undefined where `newThreadDefaults` has none.
9. `host.startThread(input)`. Success: `{ type: "command_result", content: { id, ok: true, thread: sessionKey(ref) } }`. Rejection: `ok` false with `error.message` (an `Error`) or "The thread did not start." (anything else), cut to `ERROR_MAX_CHARS`.

Every error answer has no `thread`. Reuse `result`-style building from `phone-commands.ts`; export a shared `commandResult(id, error?, thread?)` from `phone-commands.ts` and use it in both files.

Routing: `PhoneViewHost` gets `readonly start: PhoneStartHost`. `PhoneView.receive` gets `case "start_thread"`, which calls `handlePhoneStart(message.content, this.host.start)` and sends the answer exactly like the `command` case (also after a promise, unless disposed).

Store path, in `apps/desktop/electron/workspace/app-store-worktree.ts`:

- Split the body of `startThread` into `async function launchThread<T>(store, rootWorkspace: WorkspaceRef, input: StartThreadInput, publish: (ref: SessionRef) => Promise<T>): Promise<T>`. It runs `createThreadSession`, sets the pending auto title, awaits `publish(session.ref)`, then sends the prompt in the background and starts the auto title exactly as today, and returns what `publish` returned.
- `startThread` keeps its behaviour: it calls `launchThread` inside `withErrorHandling` with a `publish` that does today's `setActiveSession` and `refreshState({ selectedWorkspaceId, selectedSessionId, composerDraft: "", clearLastError: true, refreshWorktrees, activeView: "threads" })` and returns that state.
- New `export async function startThreadFromPhone(store, input: StartThreadInput): Promise<SessionRef>`. It calls `store.initialize()`, finds the root workspace (`throw new Error(\`Unknown workspace: ${input.rootWorkspaceId}\`)`when missing) and calls`launchThread`with a`publish`that awaits`store.refreshState({ refreshWorktrees: input.environment === "worktree" })`and returns the ref. Errors propagate, so the phone gets them. It does not change any window's selection or view, like`startWorktreeThread`.
- Wire it like `startThread`: the workspace owner interface and mapping in `app-store-workspace.ts`, an `AppStore.startThreadFromPhone(input)` method, and in `apps/desktop/electron/main.ts` the phone view host `start: { snapshot: () => store.snapshot(), startThread: (input) => store.startThreadFromPhone(input) }`.

`createThreadSession` already removes the worktree when the session fails, so a failed start leaves nothing behind. Main remembers the flags as the project's next defaults, as for a window start.

### 5. Project icon pages

- `WorkspaceIconOwner` (`apps/desktop/electron/workspace/workspace-icons/owner.ts`) gets `async readIcon(workspaceId: string): Promise<{ bytes: Buffer; contentType: string } | undefined>`, returning `this.store.readIcon(workspaceId)` when usable.
- `apps/desktop/electron/workspace/workspace-icons/normalize.ts` gets `export async function svgToPng(bytes: Buffer): Promise<Buffer | undefined>`. On darwin it writes the SVG to a temp dir and runs `/usr/bin/sips -s format png -Z 128 input.svg --out icon.png` with a 10 s timeout, like `normalizeIcns`, and returns the PNG bytes. On other platforms, or on any error, it returns undefined.
- `AppStore` gets `phoneProjectIcon(workspaceId): Promise<Buffer | undefined>`: the stored bytes for a PNG, `svgToPng` for an SVG.
- New in `apps/desktop/electron/remote/phone-images.ts`:

```ts
export async function projectIconMessage(
  state: DesktopAppState,
  thread: string,
  source: { readonly project: string; readonly icon: string },
  offset: number,
  attempt: number,
  readIcon: (workspaceId: string) => Promise<Buffer | undefined>,
): Promise<Message>;
```

It finds the folder in `buildThreadSidebarModel(state).folders`, checks `iconVersionFromUrl(folder.iconUrl) === source.icon`, reads the bytes, checks the size against `MAX_IMAGE_BYTES` and the type with `sniffImageType`, and answers one page with the same room computation as `imageMessage`. Any failure, or an offset that is not a whole number below the size, gives `image_missing`. Answers echo `thread`.

- `PhoneView.receive` `image_request`: when `image.type === "project_icon"`, call `projectIconMessage(this.host.snapshot(), thread, image.content, offset, attempt, this.host.readProjectIcon)`; otherwise keep `imageMessage`. `PhoneViewHost` gets `readProjectIcon(workspaceId: string): Promise<Buffer | undefined>`, wired in `main.ts` to `store.phoneProjectIcon`.

The desktop converts the SVG on every request. Icons are small, so a request is usually one page.

### 6. Core: the New thread part and the start flow

In `crates/pi-remote-core/src/view.rs`:

```rust
pub struct NewThreadView {
    pub available: bool,
    pub projects: Vec<NewThreadProjectView>,
    pub pending: bool,
    pub error: Option<String>,
}
pub struct NewThreadProjectView {
    pub id: String,
    pub name: String,
    pub worktree: bool,
    pub task_kind: bool,
    /// The image key of the project's icon.
    pub icon: Option<String>,
}
```

`ViewModel` gets `new_thread: NewThreadView` and `icons: Vec<ImageStatusView>` (the states of the icon keys, see Decision 7).

In `effects.rs`, `Event::StartThread { project: String, worktree: bool, plan: bool, text: String }`.

In `app.rs`:

- `Model` gets `starting: Option<String>` (the command id of the start in flight) and `start_error: Option<String>`.
- `fn can_start(&self) -> bool`: `self.state == ConnectionView::Demo || (self.state == ConnectionView::Online && !self.stale() && self.peer_version >= Some(NEW_THREAD_SINCE_VERSION))`. The demo keeps reporting session version 2 for images and uploads; it gets New thread through this explicit demo case, so the demo never receives messages of versions it does not handle.
- `new_thread` view: `available` is `can_start()`; `projects` from `mirror.projects` with `worktree: offers_worktree`, `task_kind: offers_task_kind`, and `icon: self.icon_key(project)` (see the thread list item below); `pending` is `starting.is_some()`; `error` is `start_error`.
- `Event::StartThread`: do nothing unless `can_start()`, `starting` is none, `text.trim()` is not empty, and the project is in `mirror.projects`. Then the environment is `Worktree` when `worktree && project.offers_worktree`, else `Local`. The kind is `Plan` when `plan`, the environment is `Worktree` and `project.offers_task_kind`, else `Spec`. Set `start_error = None`, take the id `format!("c{}", command_counter + 1)`, set `starting`, and `transmit(Message::StartThread { .. })`. On success add 1 to `command_counter`. On an error clear `starting`, and on `FrameError::TooLarge` set `start_error` to "Too long to send.".
- `Message::CommandResult { id, ok, error, thread }`: when `starting == Some(id)`, clear `starting`. When `ok` and `thread` is set, open it with the same code as `Event::OpenThread` (move that code into `fn open_thread(&mut self, thread: String) -> Cmd`). When not `ok`, set `start_error` to the error, or "The desktop refused to start the thread." when it has none. Otherwise keep today's handling.
- `session_end` in `connection.rs`: when `starting` is set, clear it and set `start_error` to `NOT_CONFIRMED`.
- `Mirror::projects_view` (thread list) skips projects with no thread in `self.threads`. This keeps today's list, where the desktop sent only such projects.
- `ProjectView` (thread list) gets `icon: Option<String>`, the same key as the New thread part's project, built by one shared helper `fn icon_key(&self, project: &Project) -> Option<String>` on `Model`. The key is `icon:<id>:<icon>`, set only when the project has an icon and either the core runs the demo or `peer_version >= Some(NEW_THREAD_SINCE_VERSION)`. `Model.peer_version: Option<u16>` is set to the session's version whenever a session opens, is kept when the session ends (so a stale list keeps its icons), and is reset to `None` when pairing starts or the demo starts. `RemoteCore::view` fills `ProjectView.icon` after `projects_view`, since `Mirror` does not know the version.

### 7. Core: project icons

Icons use the existing image queue in `images.rs`, with these changes:

- `Transfer` gets `thread: String`: the open thread for attachment and file keys, "" for icon keys. `request_image` sends `current.thread` and no longer needs an open thread. `on_image_page` and `on_image_missing` compare the message's `thread` with `current.thread` instead of `mirror.open`.
- `image_source` maps a key `icon:<project>:<icon>` (split at the last `:`) to `ImageSource::ProjectIcon { project, icon }` only when `icon_key` of the mirror's project equals the key. Otherwise the key fails without a request.
- `forget_images` (called on open and close thread) keeps every state whose key starts with `icon:`, keeps queued icon keys, and keeps the transfer in flight when it is an icon.
- `ViewModel.icons` is the `ImageStatusView` list of the states whose key starts with `icon:`.

### 7a. Demo New thread

The iOS test needs a path that offers New thread without a desktop, and App Review sees the screen too. In `crates/pi-remote-core/src/demo.rs`:

- "demo-pi-gui" gets `offers_worktree: true`, `offers_task_kind: true` and `icon: Some("demo".into())`. "demo-website" keeps no offers and no icon.
- `DemoHost::handle` gets `Message::StartThread { id, project, environment: _, kind: _, text }`. Unknown project: refuse "Unknown project". `text.trim() == "fail"`: refuse "The demo refused this start.". Otherwise add a thread with id `demo-new-<n>` (n counts from 1), the project, the first line of the text as title, status idle, and one user entry with the text. Push it with `self.change(vec![summary], None)` and reply `CommandResult { id, ok: true, error: None, thread: Some(new id) }`. Return the change first, then the result.
- `DemoHost::image` answers `ImageSource::ProjectIcon { project: "demo-pi-gui", icon: "demo" }` with `Self::image_page` (the pie PNG); any other project icon gets `image_missing`.

### 8. iOS

- `apps/ios/Pi/Views/NewThreadSheet.swift`: a sheet with a project picker (icon and name per row), a Local / Worktree segmented control shown only when the project offers a worktree, a Spec / Plan segmented control shown only when Worktree is chosen and the project offers the choice, a multi-line text field, and a Send button. Send is enabled when the text is not blank and the part is not pending. It sends `.startThread(project:worktree:plan:text:)`. It shows `error` under the field and a progress mark while pending. The defaults match the desktop: Worktree when offered, Spec.
- Accessibility identifiers: the toolbar button `new-thread`; picker rows `new-thread-project-<id>` with their icon `picker-icon-<id>`; the segmented controls `new-thread-environment` (Local, Worktree) and `new-thread-kind` (Spec, Plan); the field `new-thread-field`; the button `new-thread-send`; the error `new-thread-error`; the thread list header icon `list-icon-<id>`. `ProjectIcon` takes its identifier from the caller and sets `accessibilityValue` to "image" when it draws the loaded image and "folder" when it draws the fallback.
- `apps/ios/Pi/Views/ProjectIcon.swift`: draws `core.image(key)` when it is loaded. Otherwise it draws the `folder` SF Symbol, and asks for the key with `.loadImage(key:)` when its state (looked up in `core.view.icons`) is neither loading nor failed. A project with no key draws the folder symbol.
- The thread list's project section header draws `ProjectIcon` with the project's `icon` key before the name, the same view and folder fallback as the sheet.
- `ThreadListView`: a toolbar "+" button (`accessibilityIdentifier("new-thread")`) shown when `view.newThread.available`. It opens the sheet. The sheet closes when `core.view.thread` becomes non-nil, so the new thread shows.
- Use the theme in `apps/ios/Pi/Theme/Theme.swift` and `Text(verbatim:)` for project names, as the guardrails ask.

## Size

The change has 13 scenarios (the gate counts the two copied version scenarios). Keep it as one change:

- Two of them are existing protocol scenarios copied into the MODIFIED version requirement; only one of them changes.
- The rest is one feature end to end: wire types, desktop start, desktop icons, core, demo and one iOS test. No slice ships something usable alone. A desktop-only or core-only slice gives the user nothing on the phone, and the icon work reuses the start work's protocol version and projection.
- The estimated size is about 2,000 to 2,300 changed lines with tests and generated files, below the 3,700 lines of pull request #192.

If the user prefers slices anyway: (1) start a thread (protocol, desktop start, core, sheet without icons) and (2) project icons (icon source, desktop pages, core icon loading, icon view in the picker and the thread list). The second waits on the first.

## Spikes and assumptions

- A Playwright unit run whose `-g` matches no test exits 1 ("No tests found"), so each desktop `Verified by` fails until its test exists. Ran `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-kind-choice.spec.ts -g "no such test xyz"` in the primary checkout: exit 1. The same file without `-g`: exit 0, 1 passed.
- Electron's `nativeImage.createFromBuffer` cannot read SVG. Spike in `/tmp/spike-svg` with the repository's Electron: a 64 by 64 SVG gave `isEmpty() === true` and size 0 by 0. So `decodeWithElectron` cannot rasterize SVG icons.
- `/usr/bin/sips -s format png a.svg --out a.png` converts SVG on this Mac (Darwin 27). The output was a 64 by 64 RGBA PNG whose first pixel was `[255, 0, 0, 255]` (checked by decoding the PNG with Python's standard library). Phone access is macOS-only (epic decision of 2026-12-13), so the sips path covers every desktop that serves a phone.
- Main's `startThread` falls back to `buildCreateSessionOptions` when the input has no model, but that only covers the per-repo model scope. The window passes the model it resolved. So the phone path passes the same resolved model through `newThreadDefaults` instead of relying on the fallback (read in `createThreadSession` and `AppStore.buildCreateSessionOptions`).
- Main does not apply a project's remembered flags when the input has none (`resolveExtensionFlags` only checks the given flags). The window passes them from `extensionFlagsByWorkspace`. So the phone path passes them too.
- `createThreadSession` removes a created worktree when the session fails. So a failed start leaves no worktree (read in `app-store-worktree.ts`).
- The core's demo reports session version 2 (`images.rs`, `session_version`). So the demo gets New thread through an explicit demo case in `can_start` and `icon_key`, not by raising its version (raising it would make the core send version 3 upload messages to a demo that does not handle them).
- The app has no iOS unit test target (`apps/ios/project.yml` has only `Pi` and `PiUITests`), and `ios.mjs test --only <Target/Class/test>` runs one UI test (`-only-testing`). So the sheet is checked by one focused UI test on the demo.

## Risks / Trade-offs

- Version coordination with #192. Both raise the protocol version. The second to merge must take the next number and update the version scenario. Task 0.1 makes the implementer stop if #192 is not merged yet.
- The phone list now carries every project. Many projects take budget from the thread list. Each project costs about 100 bytes, so 50 projects take about 5 KB of the 32 KB budget.
- `offers_task_kind` is false until the project's runtime loads. The window behaves the same.
- The desktop window does not select a phone-started thread (user decision). The user is away, and changing the window's view would surprise anyone at the desk.
- SVG icons are converted on every request. Icons are small and rarely requested.

## Review bar

The scenario checks prove:

- the wire JSON of the new messages and fields, and that older JSON is unchanged (cargo);
- the protocol version numbers (cargo);
- the projection of every project, its offers and its icon version (desktop unit);
- that a valid phone start builds the same input as `newThreadStartInput` and answers with the thread id, and that every named refusal and a failed start answer with the error and start nothing (desktop unit, with a fake host);
- that icon pages join to the stored bytes, that an SVG icon arrives as a real PNG (real sips), and that every bad icon request gets `image_missing` (desktop unit);
- the core's start flow, refusal, availability rules and icon loading (cargo, with the fake desktop).

- that `startThreadFromPhone` sends the first message, never selects the thread or changes a window's view or draft, and removes its worktree when the session fails (desktop unit, fake workspace host);
- that the thread list and the New thread part carry the same icon key (cargo);
- the demo's New thread and icon (cargo);
- the iOS sheet's offered choices, disabled Send, error, navigation, and the icon or folder fallback in the picker and the thread list header (one focused UI test on the demo).

They leave out, as accepted risks:

- the store path against real git and pi: the scenario uses a fake workspace host, so a real worktree and a real session are not created (no e2e by user decision);
- that the window's New thread controller uses `newThreadStartInput` (React hook; checked by reading the diff and by TypeScript);
- the wiring in `main.ts`;
- the look of the sheet and the icons (layout, sizes, colours), checked by the user on TestFlight; the UI test checks which controls show, the image or folder state, the error and the navigation;
- the sheet against a real desktop (the UI test uses the demo);
- sips on a non-darwin desktop (phone access is macOS-only).

## Open questions

None. The user decided on 2026-12-18: icons also in the thread list, and the desktop window stays where it is.
