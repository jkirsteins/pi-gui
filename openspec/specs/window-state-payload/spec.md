# window-state-payload Specification

## Purpose

TBD - created by archiving change fix-renderer-memory-growth. Update Purpose after archive.

## Requirements

### Requirement: A window gets no child records and one copy of each shared runtime part

Main SHALL send no full child thread records (`orchestrationChildren`) to a window: not in an action reply, not in a state request reply, and not in a state push. The window keeps getting `childThreadLinks`. A runtime part that main shares between workspaces SHALL reach the window as one object.

#### Scenario: A window's replies and pushes carry no child records and one copy of the model list

- **WHEN** the app starts with 10 workspaces, the threads "Parent thread" and "Other thread" in the first one, and 20 saved child records under "Parent thread" with 500 KB of evidence each
- **AND** a test wraps every IPC handler in main and the window's `webContents.send`, to record each app state that goes to the window as an action reply, a state request reply or a state push
- **AND** the page loads the runtime of every workspace with `loadWorkspaceRuntime`
- **AND** the user clicks "Other thread", then "Parent thread", and then the page calls `getState()`
- **THEN** the record holds at least one `pi-gui:select-session` reply, one `pi-gui:state-request` reply and one state push
- **AND** no recorded state holds a child record: not a reply, not the state of a full push, and not the `set` of a change
- **AND** each recorded reply and push is under 1 MB as `v8.serialize` measures it
- **AND** in the state that `getState()` returned in the page, every workspace's runtime has the same `models` array
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/window-state-payload.spec.ts -g "a window's replies and pushes carry no child records and one copy of the model list"`

### Requirement: Main shares equal runtime parts

When main builds `runtimeByWorkspace`, each model, provider, skill and extension list SHALL be the same object as the first list before it with equal content. Each record in those lists SHALL be the same object as the first record before it with equal content. The result SHALL be equal in content to the runtimes it was built from.

#### Scenario: Equal runtime parts are shared at the user's scale

- **WHEN** `shareEqualRuntimeParts` runs on 200 runtimes, each with its own list objects: the same 1,700 models, the same 40 providers, the same 10 extensions, and 20 skills, of which 15 are equal in every runtime and 5 have paths inside their own workspace
- **THEN** the result deep-equals the input
- **AND** every runtime's `models`, `providers` and `extensions` list is the same object as the first runtime's list
- **AND** each of the 15 equal skills is the same object in every runtime, and each runtime keeps its own 5 workspace skills
- **AND** the input is over 40 MB and the result is under 2 MB, both as `v8.serialize` measures them
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-sharing.spec.ts -g "equal runtime parts are shared at the user's scale"`

### Requirement: Tests read child data the window does not get from main

A core test SHALL read a child's id, refs, title and status from `childThreadLinks` in the window state. It SHALL read fields that only main holds, such as the goal, transcript or evidence, from main's child records through a main-process test hook. It SHALL read a thread's queued thread messages from main's queue through a main-process test hook.

#### Scenario: Core tests that read child records pass and compare the same fields

- **WHEN** the core tests "create_child_thread returns after a slow worker starts, before its turn completes", "create_child_thread surfaces deterministic initial-prompt delivery failures", "24 parallel children keep drafts and final states without per-token full-state clones", "a crash ends the shell commands its family's process started" and "children nest under their parent; the archive tool archives idle own children of any outcome, keeping history and drafts" run
- **THEN** each test passes
- **AND** each test finds the child it looks for, and checks the same fields with the same expected values as before the window stopped getting child records: the running status and a non-empty transcript of the slow worker; exactly one failed record with the credential error in its latest transcript and the evidence "Initial prompt delivery failed", also after the tool call is replayed; 24 children with the initial and the streamed text in every transcript and the statuses "complete" and "failed"; one child before the crash; four children before and after the archive
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/orchestration-runtime-tools.spec.ts apps/desktop/tests/core/parallel-streaming.spec.ts apps/desktop/tests/core/runtime-process.spec.ts apps/desktop/tests/core/thread-hierarchy-archive.spec.ts -g "create_child_thread returns after a slow worker starts, before its turn completes|create_child_thread surfaces deterministic initial-prompt delivery failures|24 parallel children keep drafts and final states without per-token full-state clones|a crash ends the shell commands its family's process started|children nest under their parent; the archive tool archives idle own children of any outcome, keeping history and drafts"`
