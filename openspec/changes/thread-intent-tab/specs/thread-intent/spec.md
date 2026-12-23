## ADDED Requirements

### Requirement: Every thread's side panel has an Intent tab first

The side panel SHALL show an "Intent" tab first in every thread. It SHALL have no close button, ignore Delete and Backspace, and stay out of the chooser and the tab limit. With no saved layout, the first open SHALL select it, but Workflow in a workflow thread. A saved layout SHALL keep its selection and gain the tab. Selecting a thread SHALL NOT open the panel. Closing the selected tab when no closable tab is left SHALL select it; closing an unselected tab SHALL keep the selection.

#### Scenario: A thread with no saved layout opens on the Intent tab

- **WHEN** in the desktop app a project holds the seeded thread "Intent plain" whose first user message is "Add a **dark mode** switch to Settings." and whose reply is "On it."; the project's only model is a scripted provider that logs every request it gets; the user selects "Intent plain", then clicks "Toggle side panel", then clicks "Add tab"
- **THEN** after selecting the thread, no `workbench` element exists
- **AND** after the toggle, the panel's tabs read "Intent" and "Review", in this order, and `workbench-tab-intent` has `aria-selected="true"`
- **AND** there is no button named "Close Intent tab"
- **AND** `intent-panel` contains a `strong` element reading "dark mode", has `data-intent-kind="message"`, and holds no `intent-note`
- **AND** after "Add tab", `workbench-chooser` has no button named "Intent"
- **AND** the scripted provider's log is empty: showing the intent made no model request
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "a thread with no saved layout opens on the intent tab"`

#### Scenario: A saved layout keeps its selection and gains the Intent tab

- **WHEN** the user opens the side panel of the seeded thread "Intent plain", selects Files with "Add tab", closes the Review tab, and restarts the app; then selects "Intent plain" again and clicks "Toggle side panel"; then presses Delete with focus on the Intent tab; then clicks "Close Files tab"
- **THEN** after the restart and the toggle, the panel's tabs read "Intent" and "Files", in this order, and the Files tab has `aria-selected="true"`
- **AND** after Delete the tabs still read "Intent" and "Files"
- **AND** after "Close Files tab", the only tab reads "Intent", it has `aria-selected="true"`, `intent-panel` is visible and no `workbench-chooser` exists
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "a saved layout keeps its selection and gains the intent tab"`

#### Scenario: Layout rules put the Intent tab first

- **WHEN** `decodeTaskWorkbenchTemplate` gets a saved layout with the tools `intent`, `workflow` and `changes` and the selection `intent`; `effectiveWorkbenchView` gets the default layout from `initialWorkbenchView` with `workflowThread` false and `hasSavedLayout` false, and a saved layout with the tools [files] and the selection `files` with `workflowThread` false and `hasSavedLayout` true; `reduceWorkbench` gets a `close-tool` action for `intent` on the first effective layout, a `close-tool` action for `changes` on the layout with the tools [intent, changes] and the selection `changes`, a `close-tool` action for `changes` on the layout with the tools [intent, workflow, changes] and the selection `changes`, and a `close-tool` action for `changes` on that layout with the selection `workflow`
- **THEN** the decoded layout has the tools [intent, workflow, changes] and the selection `intent`
- **AND** the first effective layout is hidden, with the tools [intent, changes] and the selection `intent`
- **AND** the second effective layout has the tools [intent, files] and the selection `files`
- **AND** the `close-tool` action for `intent` returns the same layout object
- **AND** the `close-tool` action for `changes` returns the tools [intent] and the selection `intent`
- **AND** on the workflow layout it returns the tools [intent, workflow] and the selection `intent`
- **AND** on the workflow layout with Workflow selected it returns the tools [intent, workflow] and keeps the selection `workflow`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workbench-state.spec.ts -g "layout rules put the intent tab first"`

### Requirement: The Intent tab shows the thread's intent without a model

Main SHALL compute the intent in `readThreadIntent` from the lifecycle task state and the transcript only, and SHALL never call a model for it. The renderer SHALL read it with `getThreadIntent`. A thread whose lead's worktree has a lifecycle task state SHALL get its understanding, or before that the lead's first user message under "Not confirmed yet.". Any other thread SHALL get its own first user message. Without one, or for an unknown thread, the tab SHALL show the empty line, not an error.

#### Scenario: A thread with no user message shows the empty line

- **WHEN** a project holds the seeded thread "Intent empty" that has one assistant message "Hello." and no user message; the user selects it and clicks "Toggle side panel"
- **THEN** `intent-panel` has `data-intent-kind="empty"`, and `intent-empty` reads "No intent yet. It shows the first message once there is one."
- **AND** the panel holds no `role="alert"` element and no `.workbench__error` element
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "a thread with no user message shows the empty line"`

#### Scenario: Each kind of thread gets its intent

- **WHEN** `threadIntentOf` gets: a task state with `understanding` "U" and the first message "M"; a task state without `understanding` and the first message "M"; a task state without `understanding` and no first message; no task state and the first message "  M  "; and no task state and no first message
- **THEN** it returns, in order: `{ kind: "understanding", text: "U" }`, `{ kind: "unconfirmed", text: "M" }`, `{ kind: "empty" }`, `{ kind: "message", text: "M" }` and `{ kind: "empty" }`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-intent.spec.ts -g "each kind of thread gets its intent"`

#### Scenario: Only a lifecycle task state makes a thread a task thread

- **WHEN** `readThreadIntent` gets, with a fake `io`: a lead L in a worktree with `usesOpenSpec: true` whose task state has no `understanding`, and its worker W (a child link from L); a thread P in another worktree with `usesOpenSpec: true` that has no task state, and its child PC; and a session id that no workspace lists, in L's workspace; L's first user message is "L goal", W's is "W brief", P's is "P goal" and PC's is "PC brief"
- **THEN** L and W both get `{ kind: "unconfirmed", text: "L goal" }`
- **AND** P gets `{ kind: "message", text: "P goal" }` and PC gets `{ kind: "message", text: "PC brief" }`
- **AND** the unknown session gets `{ kind: "empty" }`, even after L's task state gets the `understanding` "U"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-intent.spec.ts -g "only a lifecycle task state makes a thread a task thread"`

#### Scenario: A lifecycle task shows its first message, then the confirmed understanding live, in the lead and its worker

- **WHEN** in the desktop app the user starts a worktree thread in an OpenSpec project with the message "Show what the thread wants."; the scripted model answers it by calling `set_stage` with stage "design", task name "Intent demo" and the understanding "## Understanding\n\nShow the **goal** in the side panel.\n\n```mermaid\nflowchart TD\n  A[Thread] --> B[Intent tab]\n```"; while the card "Does this capture what you want?" is open the user clicks "Toggle side panel"; then the user answers the card with "Yes, that's right" without selecting another thread; then a designer worker of the task is created with `create_child_thread` and the user selects the worker's thread and opens its side panel
- **THEN** while the card is open, `intent-panel` has `data-intent-kind="unconfirmed"`, `intent-note` reads "Not confirmed yet.", and the panel contains "Show what the thread wants."
- **AND** after the answer, without a reselect, `intent-panel` has `data-intent-kind="understanding"`, holds no `intent-note`, has a heading "Understanding" and a `strong` element reading "goal", and its `mermaid-block` has `data-state="diagram"`
- **AND** in the worker's thread, the Intent tab is selected, `intent-panel` has `data-intent-kind="understanding"`, and its text equals the lead's `intent-panel` text
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "a lifecycle task shows its first message, then the confirmed understanding live, in the lead and its worker"`

### Requirement: The intent follows the task state file

Main SHALL watch the lifecycle task state file of every task worktree workspace, in the new task folder and in the old `.pi/task` folder the lifecycle falls back to, also before the file or its folders exist, and until the app really quits. Each change of the file SHALL bump that workspace's `taskStateRevision` in the app state. The open Intent tab and the phone view SHALL read the intent again on that bump, so no title or `updatedAt` change is needed.

#### Scenario: The watcher reports a state file created in folders that did not exist

- **WHEN** a `TaskStateWatcher` is synced with a temporary worktree folder that has no `.pi-gui` folder; then the test creates `.pi-gui/bundled-plugins/lifecycle/state.json` in it; then writes the file again; then syncs the watcher with no folders and writes the file once more
- **THEN** the watcher reports that folder once or more after the creation, and again after the second write
- **AND** it reports nothing after the sync with no folders
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-state-watcher.spec.ts -g "the watcher reports a state file created in folders that did not exist"`

#### Scenario: An open Intent tab follows task state writes that change no title

- **WHEN** in the desktop app the user starts a worktree thread in an OpenSpec project with the message "Show what the thread wants.", the scripted model answers "Done." with no tool call, and the user opens the side panel on the Intent tab; then, with the tab open, the test writes the task state file with the same stage and `taskName` and the `understanding` "## Written\n\nBy the test."; then writes it again without `understanding`
- **THEN** before the first write, `intent-panel` has `data-intent-kind="unconfirmed"`
- **AND** after the first write, without a reselect, it has `data-intent-kind="understanding"` and a heading "Written", and `.chat-header__title` reads the same text as before the write
- **AND** after the second write it has `data-intent-kind="unconfirmed"` again
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "an open intent tab follows task state writes that change no title"`

#### Scenario: The watcher reports a write to the old task folder the lifecycle falls back to

- **WHEN** a temporary worktree folder has `.pi/task/state.json` with stage "discuss" and a new task folder `.pi-gui/bundled-plugins/lifecycle/` that holds only `review-log.md`, so `taskDir` keeps the old folder; a `TaskStateWatcher` is synced with it; then `writeState` from `plugins/lifecycle/src/state.ts` writes the understanding "Updated legacy state"
- **THEN** `taskDir` of the folder still ends with `.pi/task`, and `readState` gives the understanding "Updated legacy state"
- **AND** the watcher reports that folder at least once after the write
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-state-watcher.spec.ts -g "the watcher reports a write to the old task folder the lifecycle falls back to"`

#### Scenario: A cancelled quit keeps the intent following the task state file

- **WHEN** in the desktop app a worktree thread in an OpenSpec project is running (the scripted model holds its reply) and its Intent tab is open with `data-intent-kind="unconfirmed"`; the test makes the quit prompt answer "Cancel" and calls `app.quit()`; then, after the prompt, the test writes the task state file with the same stage and `taskName` and the `understanding` "## After cancel"
- **THEN** the app is still running and the thread is still running
- **AND** that workspace's `taskStateRevision` in the desktop state grows after the write
- **AND** `intent-panel` has `data-intent-kind="understanding"` and a heading "After cancel"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "a cancelled quit keeps the intent following the task state file"`
