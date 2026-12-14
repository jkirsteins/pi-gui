# startup-loading Specification

## Purpose

TBD - created by archiving change lean-startup-loading. Update Purpose after archive.

## Requirements

### Requirement: The saved catalog is the thread list

The app SHALL list threads from its saved catalog. It SHALL NOT read pi session files to find threads at launch, when a workspace is opened, or when the window is focused. It SHALL read them only for folders given at launch and folders newly added to the app. At launch it SHALL load the runtime snapshot of the selected workspace only.

#### Scenario: Launch with many saved workspaces touches only the selected one

- **WHEN** the app launches with the lag probe on, no folders given at launch, and a saved catalog of 41 workspace folders that each have one saved thread, where project A is the saved selection, and once A's runtime has models the user opens workspace B, then adds the already known folder C again through the add-folder request, a message "Focus check" is then appended to the session file of C's shown thread, the window is focused, and once the thread shows "Focus check" the app quits
- **THEN** when A's runtime first has models, the state's `runtimeByWorkspace` has exactly one key, A's workspace id
- **AND** once B is the selected workspace, `runtimeByWorkspace` has exactly two keys, A's and B's workspace ids
- **AND** the main summary the lag probe writes at quit counts no `driver:syncWorkspace` call and no `driver:reconcileWorkspace` call
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lean-startup.spec.ts -g "launch with many saved workspaces touches only the selected one"`

### Requirement: A workspace's runtime loads when it is first shown

The app SHALL load a workspace's runtime snapshot the first time the workspace is shown: when one of its threads or the workspace itself is selected, or when the Settings, Skills, Extensions or New thread screen shows that project. A runtime loaded this way SHALL be the workspace's own, including the skills and extensions in its checkout's `.pi` folder.

#### Scenario: Selecting a thread in another workspace loads its runtime

- **WHEN** the app has launched as in "Launch with many saved workspaces touches only the selected one", workspace D has a project skill `d-skill` in `.pi/skills/d-skill/SKILL.md`, and the user selects D's thread in the sidebar
- **THEN** the state's `runtimeByWorkspace` gets an entry for D whose skills include `d-skill` and whose models are not empty
- **AND** the composer no longer shows "Starting pi..."
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lean-startup.spec.ts -g "selecting a thread in another workspace loads its runtime"`

#### Scenario: The Settings, Skills, Extensions and New thread screens load the project they show

- **WHEN** the app has launched with project A selected and projects E, F, G and H not loaded, E has a project skill `e-skill` in `.pi/skills/e-skill/SKILL.md`, and the user does each of these in turn: opens Skills and picks E in its project picker; opens Extensions and picks H in its project picker; switches the model scope to Per repo in Settings, opens Settings > Models and picks G in its workspace picker; opens New thread and picks F in its project picker
- **THEN** the Skills screen lists `e-skill`
- **AND** after each pick, the state's `runtimeByWorkspace` gets an entry with at least one model for the picked project (E, H, G, then F)
- **AND** the New thread composer does not show "Starting pi..."
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lean-startup.spec.ts -g "the settings, skills, extensions and new thread screens load the project they show"`

### Requirement: A change for every workspace refreshes only loaded runtimes

When a change affects the runtime of every workspace, such as adding or removing a custom endpoint or switching a pi add-on, the app SHALL refresh the runtimes that are loaded and SHALL NOT load the others. A workspace loaded later SHALL show the change.

#### Scenario: A custom endpoint reaches a project opened later

- **WHEN** the app runs with projects A and B, only A's runtime is loaded, and the user adds the custom endpoint `ollama-local` in Settings
- **THEN** the state's `runtimeByWorkspace` has no entry for B
- **AND WHEN** the user then selects project B
- **THEN** B's runtime lists provider `ollama-local`
- **AND WHEN** the user then selects project A again and removes `ollama-local` in Settings, which now shows project A
- **THEN** neither A's nor B's runtime lists provider `ollama-local`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/custom-endpoints.spec.ts -g "a custom endpoint reaches a project opened later"`

### Requirement: The catalog keeps each thread's model provider

When the app saves a live thread to the catalog, it SHALL save the provider of the thread's current model with it. When the thread has no model, the saved entry SHALL have no provider.

#### Scenario: A saved live thread keeps its provider

- **WHEN** the driver saves a live thread whose current model is `openai/gpt-5`, and then saves a second live thread that has no model
- **THEN** the first catalog entry has provider `openai`
- **AND** the second catalog entry has no provider
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a saved live thread keeps its provider" packages/pi-sdk-driver/test/session-supervisor-persist.test.mts`

### Requirement: Worktree refresh runs git only in folders that can own worktrees

When the app refreshes the worktree list, it SHALL run git only in saved folders that are not app task worktrees. A task worktree SHALL keep its place under the project that owns it.

#### Scenario: Task worktrees are not inspected

- **WHEN** the worktree list is refreshed for one project folder and five app task worktrees of that project
- **THEN** git inspection runs once, for the project folder
- **AND** the worktree refresh runs once, for the project folder
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/worktree-sync.spec.ts -g "task worktrees are not inspected"`
