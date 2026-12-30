## Context

The agreed UX is in backlog doc-3 (TASK-347.1), with mockups D1 (sidebar row), D3 (picker entry) and D-form (form). The mockup copy is illustrative. Structure and placement bind.

What exists today:
- Sidebar: `apps/desktop/src/features/threads/sidebar.tsx` renders the `.sidebar__new` New thread button, then `.sidebar__nav` (Scheduled, Backlog, Settings).
- New thread view: `src/features/threads/new-thread-view.tsx` with `ProjectPickerMenu` (`project-picker-menu.tsx`), whose last item is "Add folder...".
- Command palette: it exists (`src/features/command-palette/`). Actions come from `buildPaletteActions` in `palette-actions.tsx`, fed by `use-desktop-commands.ts`.
- Main-pane views switch on `snapshot.activeView` (`AppView` in `contracts/desktop-state.ts`), in `src/app/App.tsx`.
- Adding a folder: `addWorkspace(store, path)` in `electron/workspace/app-store-workspace.ts`.
- Starting a thread: `beginThreadStart(store, input)` in `electron/workspace/app-store-worktree.ts`. `startThread` (desktop) shows the start view; `startThreadFromPhone` returns the `SessionRef`.
- Persisted UI settings: `PersistedUiState` in `electron/persistence/app-store-persistence.ts`. `integratedTerminalShell` is a string setting that is persisted, decoded and held in `DesktopAppState`.
- The phone's project list: `projectThreads(state)` in `electron/remote/phone-projection.ts` maps every folder of `buildThreadSidebarModel(state)` to a phone `Project`. The phone gets it in `state_snapshot` and `state_change`.
- Tests: `stubNextOpenDialog(harness, paths)` stubs the folder picker; `startStopWorkRig` runs the app against a scripted model server; `tests/helpers/remote-bridge.ts` pairs a test phone (see `launchPhoneApp` in `tests/core/remote-api.spec.ts`).

## Goals / Non-Goals

Goals: the three entry points, the form, the remembered base folder, the refusal, and creation of folder, repo, project and first local thread, in one main-process function.

Non-goals: the bootstrap agent and any wrapper prompt (TASK-347.3); the phone UI and a remote API command (TASK-347.4); a typed path field; abbreviating paths with `~`; model, effort or extension-flag choices in the form (the thread uses the defaults).

## Spikes

1. **A local thread starts in a repo with no commits.** Throwaway Playwright spec in `/tmp/np-spike`, run against the primary checkout's built app with `startStopWorkRig`. The workspace was a new empty folder after `git init` (no commits). `startThreadFromSurface(window, { prompt: "A reading list app" })` started a local thread. Result: pass. The scripted model got `"A reading list app"` as the first user message. The system prompt held the repo path. The selected workspace path was the repo. The repo held only `.git` and `git status --short` was empty afterwards. No lifecycle question card showed in this setup.
2. **How the phone's project list is made.** Read `projectThreads` (`phone-projection.ts`) and `snapshotMessages`. Every sidebar folder becomes a phone project. The snapshot first lists projects that own a listed thread, and sends the rest in a follow-up `projects` message. A new project with a new thread is in the first snapshot. `tests/core/remote-api.spec.ts` ("a paired phone gets the thread list and live numbered changes") already reads `first.content.projects` from a paired test phone, so a test can do the same.
3. **A command palette exists.** `src/features/command-palette/palette-actions.tsx`. So the palette entry is in scope.
4. **`beginThreadStart` trims the prompt.** `prompt: input.prompt?.trim()`. The description is sent as typed, minus leading and trailing white space. This is existing New thread behaviour and is kept.

## Decisions

### 1. One main-process module: `apps/desktop/electron/workspace/new-project.ts`

It exports:
- `defaultNewProjectBaseFolder(projectPaths: readonly string[], homeDir: string): string`. Pure. Counts `dirname(path)` for each path. Returns the parent with the highest count; on a tie, the one met first in `projectPaths`. Returns `join(homeDir, "Projects")` when `projectPaths` is empty.
- `inspectNewProjectTarget(baseFolder: string, name: string): Promise<NewProjectTarget>` where `NewProjectTarget = { readonly path: string; readonly blocked: boolean }`. `path = join(baseFolder, name.trim())`. `blocked` is true when `readdir(path)` succeeds with at least one entry, or when `path` exists and is not a folder. A missing path or an empty folder gives `blocked: false`.
- `createNewProject(host: WorkspaceOwnerHost, input: CreateProjectInput): Promise<SessionRef>` where `CreateProjectInput = { readonly baseFolder: string; readonly name: string; readonly description: string }`. Steps, in order:
  1. Validate: `name.trim()` is non-empty, is not `.` or `..`, and has no `/` or `\`. Else throw `Error("Enter a folder name, not a path.")`.
  2. `inspectNewProjectTarget`. When `blocked`, throw `Error("<path> already exists and is not empty.")` before any disk change.
  3. `mkdir(path, { recursive: true })`.
  4. `execFile("git", ["init"], { cwd: path })` (promisified). A failure throws its message.
  5. `await addWorkspace(host, path)` (export the existing `addWorkspace` from `app-store-workspace.ts`; it is the same path as "Add folder..."). Then find the workspace whose `path` equals `await realpath(path)` in the store state. Throw when it is missing.
  6. Save `baseFolder` as `newProjectBaseFolder` in the store state (persisted).
  7. `const { record } = await beginThreadStart(host, { rootWorkspaceId: workspace.id, environment: "local", prompt: input.description })`. Return `{ workspaceId: record.workspaceId, sessionId: record.sessionId }`.

The desktop entry, `AppStore.createProject(input): Promise<DesktopAppState>`, wraps it in `withErrorHandling` and returns `store.showThreadStart(sessionKey(ref))`, like `startThread`. TASK-347.4 later calls `createNewProject` from the phone bridge.

Why this shape: the creation logic lives in the main process, and the desktop UI is only one caller of it. The user asked for one shared creation path that the phone slice (TASK-347.4) can call later; this module is that path, and this change builds no remote API for it. It also reuses the existing add-folder and thread-start paths, so the project and thread are ordinary. The re-check in step 2 guards the time between the form's check and Create.

### 2. The remembered base folder

Add `newProjectBaseFolder: string` to `DesktopAppState` (default `""`) and `newProjectBaseFolder?: string` to `PersistedUiState`. Follow `integratedTerminalShell` in every place it is decoded, listed and saved in `app-store-persistence.ts`. Do not bump the ui-state version: the field is optional.

The default shown in the form: `newProjectBaseFolder` when non-empty, else `defaultNewProjectBaseFolder(paths of primary workspaces in state order, app.getPath("home"))`. Primary means `kind === "primary"`, so app worktrees do not count.

### 3. IPC: four narrow calls

In `contracts/ipc.ts`, `electron/preload.ts` and `electron/ipc/register-desktop-ipc.ts`, with argument checks in `electron/ipc/request-validation.ts`:
- `getNewProjectDefaults(): Promise<{ readonly baseFolder: string }>`.
- `inspectNewProjectTarget(baseFolder: string, name: string): Promise<NewProjectTarget>`.
- `pickNewProjectBaseFolder(): Promise<string | undefined>`: `dialog.showOpenDialog` with `properties: ["openDirectory", "createDirectory"]`, title "Choose where to create the project". Undefined when cancelled.
- `createProject(input: CreateProjectInput): Promise<DesktopAppState>`: runs in the window action queue like `startThread`.

Put `NewProjectTarget` and `CreateProjectInput` in `contracts/desktop-state.ts`.

### 4. The view

Add `"new-project"` to `AppView` and add `value !== "new-project" &&` to the list of allowed values in `expectAppView` (`electron/ipc/request-validation.ts`, lines 167-180), which checks the `setActiveView` request. Do not add it to `toAppView` in `app-store-persistence.ts`: like `"backlog"`, the view is not restored after a restart. `App.tsx` renders a new `NewProjectView` (`src/features/projects/new-project-view.tsx`) for it. It reuses the New thread view's layout classes (`canvas canvas--new-thread`, `new-thread__hero`, logo, eyebrow "New project").

Form state is local to the view:
- On mount: `getNewProjectDefaults()` fills Location.
- Location is a read-only text field (`aria-label="Location"`). "Change..." calls `pickNewProjectBaseFolder()` and replaces Location when it returns a path.
- Name: text input, `aria-label="Name"`. Below it, `data-testid="new-project-target"` shows `Creates <path>` when Name is non-empty.
- On every Location or Name change, call `inspectNewProjectTarget` and keep only the answer for the latest input. When `blocked`, show `role="alert"` with `<path> already exists and is not empty.`.
- "What do you want to build?": textarea, `aria-label="What do you want to build?"`.
- Create button, label "Create project". Disabled while Name is empty, while the latest check is pending or blocked, and while creating.
- Create calls `createProject`. A store error shows through the existing `lastError` path.

`"new-project"` behaves like `"new-thread"` for the primary sidebar toggle (`canTogglePrimarySidebar` in `src/app/app-shell-utils.ts`). The topbar shows `/ New project` for it (`src/app/topbar.tsx`).

### 5. The entry points

- Sidebar (`sidebar.tsx`): a `<button className="sidebar__new-project">` with a new `FolderPlusIcon` (in `src/ui/icons`) and the text "New project", right after `.sidebar__new`, before `.sidebar__nav`. Not disabled when no project is selected. CSS: `background: transparent; border: none;` and a `font-size` smaller than `.sidebar__new`, muted text color. Click: `onSetActiveView("new-project")`.
- Picker (`project-picker-menu.tsx`): new prop `onNewProject: () => void`. A `menuitem` "New project..." right after "Add folder...". `entryCount` becomes `projects.length + 2`.
- Palette (`palette-actions.tsx`): new context field `newProject: () => void`. Action `{ id: "new-project", title: "New project", icon: <FolderPlusIcon />, run: context.newProject }`, listed always, right after "Open folder...". Wired in `use-desktop-commands.ts`.

## Risks / Trade-offs

- An abandoned attempt leaves an empty repo project. The user removes it like any project (agreed in doc-3).
- If `git init` fails, the created folder stays, empty. No project is added. The error shows. Accepted: rare, and harmless.
- A description that starts with `/` or `!` runs as a slash or shell command, as in New thread. Accepted: TASK-347.3 owns the first message.
- The pi-gui lifecycle plugin may ask its setup question in the new thread (a project without OpenSpec). This is existing behaviour; TASK-347.3 decides the bootstrap flow.

## Review bar

The checks prove, on the real Electron app with fixture data and a scripted model:
- The three entry points open the form; the sidebar row's computed background, border and font size; the row works with no project and the form then defaults to `~/Projects`.
- The form fields, the live target path, the prefilled default, and that the last used base folder survives a restart (folder picker stubbed in the main process).
- The refusal: error text, disabled Create, and an unchanged folder; an empty folder is accepted.
- Create: folder, `.git`, no commits, the sidebar project, the opened thread's project path, the first user message the model received, and no worktree.
- The project list a paired test phone receives over a local relay.
- The first-time default rule (most projects, tie, `~/Projects`), as a unit test.

Left out (accepted risk):
- The real macOS open panel (it is stubbed).
- Pixel-level look of the row and form beyond the computed styles above.
- A real provider conversation.
- The phone test runs on macOS only (phone access is macOS only), so Linux CI skips it.
- The `git init` failure path and the name validation in step 1 have no scenario.
