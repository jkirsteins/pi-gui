# runtime-processes Specification

## Purpose

Defines where pi sessions and pi extensions run in pi-gui: outside Electron's main process, in one runtime process per thread family plus one workspace runtime. It also defines how that boundary keeps session behaviour, event order, catalog ownership, calls into main and the existing desktop flows intact.

## Requirements

### Requirement: pi runs outside Electron's main process

The system SHALL load and run the pi SDK driver, every pi session and every pi extension in an Electron utility process, never in Electron's main process. This includes user-installed extensions, project extensions, MCP clients and pi-gui's built-in extensions, both for threads and for workspace-level work such as Settings.

#### Scenario: Extensions load and run outside main

- **WHEN** a workspace has a project extension that records `process.pid` each time it loads and each time its tool runs, the Settings page lists the workspace's extensions, and a thread runs a turn that calls that tool
- **THEN** at least one load was recorded for Settings and one for the thread, and every recorded pid differs from the pid of Electron's main process
- **AND** the pid recorded by the tool equals the pid the app reports for that thread's runtime process, and Electron's process metrics list that pid with the type "Utility"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "pi extensions load and run only outside the main process"`

#### Scenario: The packaged app runs pi in a runtime process

- **WHEN** the packaged app opens a thread and sends a message to a scripted model
- **THEN** the reply appears in the thread
- **AND** the thread's runtime process has a pid other than main's, and its entry file lies inside the app archive
- **Verified by:** `pnpm --dir apps/desktop run test:prod:packaged-runtime`

### Requirement: pi-gui's built-in extensions run in the runtime process

The system SHALL build pi-gui's built-in extensions (orchestration, scheduled tasks, task lifecycle, and the Claude bridge when it is bundled) inside the runtime process, and SHALL offer their tools to the thread's model as before.

#### Scenario: Built-in tools are offered and work in a thread

- **WHEN** a thread sends a message to the scripted model, and the model calls the lifecycle's `ask_user` tool and the user picks the first option in the window
- **THEN** the model's request lists `create_child_thread`, `create_scheduled_task` and `ask_user` among its tools
- **AND** the question card appears in the thread, and the tool result the model receives names the picked option
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "pi-gui's built-in tools are offered and answered in a thread's runtime process"`

#### Scenario: The runtime builds the built-ins from its configuration

- **WHEN** the runtime process builds its built-in extensions from a configuration that says the Claude bridge is bundled, and again from one that says it is not
- **THEN** the first list holds the orchestration, scheduled-task, lifecycle and Claude bridge built-ins, and the second holds the same list without the Claude bridge
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-entry.spec.ts -g "the runtime builds pi-gui's built-ins from its configuration"`

### Requirement: Test controls of the runtime are inert outside test mode

The system SHALL ignore the runtime start gate variable when the app does not run in test mode.

#### Scenario: The start gate is ignored outside test mode

- **WHEN** the runtime starts with the start gate variable naming an existing file, once with test mode on and once with test mode off
- **THEN** with test mode on it waits before reporting ready, and with test mode off it reports ready without waiting for the file
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-entry.spec.ts -g "the runtime start gate is ignored outside test mode"`

### Requirement: One runtime process per thread family

The system SHALL run all threads of one family in the same runtime process and threads of different families in different runtime processes. A family is a root thread and every thread it started, transitively, through orchestration links. A thread that no thread started, including a fork, is the root of its own family. A thread SHALL never change family.

#### Scenario: A lead and its child share a process

- **WHEN** a thread starts a child thread with `create_child_thread`, and a second thread is started from New thread
- **THEN** a tool run in the lead and a tool run in the child report the same pid
- **AND** a tool run in the second thread reports a different pid
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a lead and its child thread share one runtime process and another thread has its own"`

#### Scenario: A child is routed to its parent's family, also after a restart

- **WHEN** a child thread is created under a parent, both while its orchestration link is still being recorded and after the app restarts with the saved links
- **THEN** every request for the child goes to the parent's family process, and a grandchild goes to the same process
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a child thread is routed to its root's family before and after a restart"`

#### Scenario: Standalone threads are roots

- **WHEN** a thread is started from New thread, a thread is started by a scheduled task, and after a restart a child exists whose orchestration link was never saved
- **THEN** each of the three is the root of its own family, with a process of its own
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a new thread, a scheduled task's thread and an unlinked child are each the root of their own family"`

#### Scenario: A fork is its own family

- **WHEN** a thread that belongs to a family is forked
- **THEN** the fork is created through the source thread's process and every later request for the fork goes to a new family process of its own
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a fork becomes the root of its own family"`

### Requirement: Process-wide state stays inside its family

The system SHALL keep changes an extension makes to process-wide state, such as `process.env`, visible only to threads of the same family. Each runtime process SHALL start with the environment main had prepared, including main's `PATH`.

#### Scenario: An environment change stays in its family

- **WHEN** a project extension's tool sets an environment variable in a lead thread, and the same extension's tool reads it in the lead's child thread and in a thread of another family
- **THEN** the child reads the value the lead set, and the thread of the other family reads no value
- **AND** the `PATH` every runtime process reports equals the `PATH` of Electron's main process
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "an extension's environment change stays inside its family"`

### Requirement: Family processes start on demand and stop when their task is archived

The system SHALL start a family's runtime process when one of its threads is opened or given work. The process SHALL keep running, however long it is unused, until no thread of the family is unarchived, or the app quits. Then main SHALL ask it to stop: it closes its sessions, ends the process groups its commands started, and exits. A process that has not exited when a bounded wait ends SHALL be killed, and main SHALL then end its process groups.

#### Scenario: Archiving a task ends its family's process and its children

- **WHEN** a lead thread and its child thread share a runtime process, a shell command in the child has left a background process running, and the user archives the lead with the threads it started
- **THEN** the family's runtime process exits, the project extension recorded `session_shutdown` for both threads, both session lease files are gone, and the background process is no longer alive
- **AND** thread B of another family keeps its runtime process pid
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "archiving a task ends its family's process and the processes its commands started"`

#### Scenario: A process stops only when its last unarchived thread is archived

- **WHEN** on a test clock a family of a lead and a child is hidden and idle for an hour, then the child is archived, then the lead is archived and its process exits on its own with code 0; a second family is archived whose process does not exit before the bounded wait ends; a third family is archived whose process exits with a non-zero code while it stops; and a fourth family's process exits while main reads the catalog after its last thread's archive
- **THEN** no stop is asked during the hour or after the child's archive, and exactly one stop is asked after the lead's archive
- **AND** main signals none of the first family's process groups, kills the second family's process and ends its process groups only after its bounded wait, and ends the third family's process groups at its exit
- **AND** the fourth archive completes without an error and asks no process to stop
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a family's process stops only when its last unarchived thread is archived"`

#### Scenario: A process whose first thread failed to start is still stopped

- **WHEN** creating a new standalone thread fails with an error from a process that has started, and the app then quits
- **THEN** the create rejects with that error, main asks that process to stop, and the process is among those main waits for and kills at quit if it is still alive
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a process whose first thread failed to start is asked to stop and still ended at quit"`

#### Scenario: Work for a stopped family starts its process

- **WHEN** a family has no process, and a scheduled task fires for one of its threads, or another thread sends a message to one of its threads
- **THEN** a process is started for that family and the message is delivered to it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "work for a thread of a stopped family starts the family's process"`

#### Scenario: Quitting ends every runtime process

- **WHEN** the app quits while two families and the workspace runtime are running, a shell command in each family has left a background process running, and one of the families is blocked by its project extension's busy loop
- **THEN** none of the runtime pids is alive afterwards, and neither background process is alive
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "quitting the app ends every runtime process"`

### Requirement: Workspace-level work runs in the workspace runtime

The system SHALL run workspace-level work that loads extensions but belongs to no thread in one workspace runtime process: runtime snapshots, settings and model lists, MCP server lists and the MCP command line, skill and extension lists, and session-file scanning. It SHALL answer workspace and session lists from main's catalog. The workspace runtime SHALL run until the app quits.

#### Scenario: Settings read from the workspace runtime with no thread open

- **WHEN** no thread is open, the workspace has a project extension that registers a model provider, an `mcp.json` server and a project skill, and Settings is opened
- **THEN** the model picker lists the extension's model, the MCP settings list the server, and the skill list shows the skill
- **AND** the only runtime process the app reports is the workspace runtime, with a pid other than main's
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "settings read models, MCP servers and skills from the workspace runtime"`

#### Scenario: Workspace-level requests go to the workspace runtime

- **WHEN** main asks for a runtime snapshot, the MCP server list, workspace sync, a workspace rename and a session file path, lists workspaces and sessions, and generates a thread title
- **THEN** the first five go to the workspace runtime and to no family process, and the lists and the title are answered in main with no request to any runtime
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "workspace-level requests go to the workspace runtime and catalog lists stay in main"`

### Requirement: Session events cross the boundary in order and per session

The system SHALL deliver each session's events to main in the order the driver emitted them. It SHALL hold a session's next event until main has handled the previous one, as the in-process driver does today. A slow handler for one session SHALL NOT hold back another session's events.

#### Scenario: One session's events keep their order

- **WHEN** a runtime process emits a few thousand events for two sessions, interleaved
- **THEN** main receives each session's events in exactly the order they were emitted
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/runtime-process.test.mts "each session's events reach main in the order the runtime emitted them"`

#### Scenario: The next event waits for main

- **WHEN** main's listener for a session has not finished handling an event
- **THEN** the runtime does not deliver that session's next event until the listener finishes
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/runtime-process.test.mts "a session's next event waits until main has handled the previous one"`

#### Scenario: Sessions do not hold each other back

- **WHEN** main's listener for session A is held open by the test
- **THEN** all events of session B in the same runtime process still reach main
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/runtime-process.test.mts "a held listener for one session does not hold back another session's events"`

### Requirement: Calls across the boundary keep their outcome

The system SHALL return every result of a request across the boundary, or reject it with the same error message, error code and error details the in-process call would give. Cancelling a call SHALL cancel the work on the other side. A request to a runtime process that exits SHALL be rejected, not left pending. Main and a runtime process built from different protocol versions SHALL refuse to work together.

#### Scenario: Errors keep their code

- **WHEN** opening a session in a runtime process fails because another process holds its lease
- **THEN** the promise in main rejects with code `SESSION_LEASED`, the same message, and the holder's pid and surface in its details
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/runtime-process.test.mts "a runtime error reaches main with its code and message"`

#### Scenario: An aborted call is cancelled in main

- **WHEN** the runtime calls main for a turn capture and then aborts that call's signal
- **THEN** the abort signal main's handler received is aborted
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/runtime-process.test.mts "a call the runtime aborts is cancelled in main"`

#### Scenario: Requests to an exited process are rejected

- **WHEN** a runtime process exits while main has requests waiting on it
- **THEN** every waiting request rejects with a runtime-exited error
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/runtime-process.test.mts "requests to a runtime process that exits are rejected"`

#### Scenario: Protocol versions must match

- **WHEN** a runtime process announces a protocol version other than main's
- **THEN** main refuses it and the start fails with an error naming both versions
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/runtime-process.test.mts "a runtime with another protocol version is refused"`

### Requirement: Settings main owns reach the runtime

The system SHALL give each runtime process main's current values for switched-off built-in extensions, switched-on bundled MCP servers and each session's extension flags, before the requests that depend on them and again whenever main changes one.

#### Scenario: A pushed value applies to the next request

- **WHEN** main pushes a configuration that switches a built-in off and sets a session's extension flag, and then asks the runtime to open that session
- **THEN** the session loads without the built-in's tools and with the flag's value
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/runtime-process.test.mts "configuration main pushes applies to the next request"`

#### Scenario: Switching a built-in off reaches an open thread

- **WHEN** the user switches the "Scheduled tasks" built-in off in Settings and runs `/reload` in an open thread, then switches it on and runs `/reload` again
- **THEN** the model's next request after the first reload does not list `create_scheduled_task`, and its next request after the second reload lists it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "switching a built-in off in Settings reaches an open thread's runtime"`

#### Scenario: A child's extension flag reaches its runtime

- **WHEN** a child thread is created and the app later restarts
- **THEN** the child's extensions read its parent's session id from their flag, both times
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/child-parent-flag.spec.ts -g "a child thread reads its parent session id, also after a restart"`

#### Scenario: Switching a bundled MCP server off reaches threads

- **WHEN** a bundled MCP server is switched off in Settings
- **THEN** threads no longer offer its tools and the sidebar badge no longer counts it
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "switching a bundled server off hides it from threads and the badge"`

### Requirement: Main is the only writer of the catalog

The system SHALL write `catalogs.json` only from Electron's main process. Runtime processes SHALL read and change the catalog through main. A catalog store SHALL refuse to write when it runs inside a runtime process.

#### Scenario: Runtime catalog changes go through main

- **WHEN** a runtime process running in a separate OS process creates, renames and archives a session
- **THEN** main's catalog store receives every write and the catalog file holds the result
- **AND** the runtime process opened no catalog store of its own
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/runtime-process.test.mts "a runtime process changes the catalog only through main"`

#### Scenario: A store inside a runtime process refuses to write

- **WHEN** a catalog store is asked to write while the process is marked as a runtime process
- **THEN** the write is refused with an error and the catalog file is unchanged
- **Verified by:** `pnpm --filter @pi-gui/catalogs build && node plugins/lifecycle/bin/check.mjs packages/catalogs/test/json-catalog-store.test.mts "a catalog store refuses to write inside a runtime process"`

### Requirement: Calls from the runtime reach main and take effect there

The system SHALL carry every call a runtime process makes into main to main's handler for the calling thread, with the same effect as today. This covers turn capture, MCP sign-in links, notification muting, every orchestration call (tools, archive, stand-down) and every scheduled-task tool.

#### Scenario: A thread starts a child thread and a scheduled task

- **WHEN** a thread's model calls `create_child_thread` and then `create_scheduled_task`
- **THEN** the child thread appears under the thread in the sidebar, and the scheduled task is listed with the thread as its creator
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a thread starts a child thread and a scheduled task from its runtime process"`

#### Scenario: Every orchestration and scheduled-task call reaches main

- **WHEN** a runtime-side built-in, joined to main's handlers through an in-memory channel, makes each orchestration call (`list_threads`, `read_thread`, `send_message_to_thread`, `stop_child_thread`, `archive_child_threads`, archive task, stand down task) and each scheduled-task call (create, list, update) from a thread
- **THEN** main's matching handler runs once per call for that thread, and the tool receives the handler's result
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-bridges.spec.ts -g "every orchestration and scheduled-task call reaches main's handler for the calling thread"`

#### Scenario: A schedule update keeps the fields the tool left out

- **WHEN** a weekly task on Monday and Wednesday at 09:00 is updated from a runtime with only a new time of 21:00
- **THEN** the task in main runs weekly on Monday and Wednesday at 21:00
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-bridges.spec.ts -g "a schedule update from a runtime keeps the fields the tool did not change"`

#### Scenario: A turn's file changes are captured by main

- **WHEN** a thread in a git workspace runs a turn in which the model writes a file with a tool
- **THEN** the thread shows a changes card for that turn that lists the file
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a turn in a runtime process gets its changes captured by main"`

#### Scenario: An MCP sign-in link from a thread reaches main

- **WHEN** a thread runs `/mcp login` for an `mcp.json` server that needs an OAuth sign-in
- **THEN** main's sign-in link handler receives a link on the OAuth server's origin, as recorded by a test hook in main
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "an MCP sign-in link from a thread's runtime reaches main's handler"`

#### Scenario: A thread mutes its notifications in main

- **WHEN** a project extension's tool in thread A emits pi-gui's notifications-muted event for A's session
- **THEN** main's notification filter reports A as muted and thread B of another family as not muted
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a thread's request to mute notifications mutes it in main"`

### Requirement: Extension views and questions work across the boundary

The system SHALL run an extension view's backend in the runtime process of the thread it belongs to, while its frame, asset checks, host actions and activation timeout stay in main. A view SHALL get a new backend when its thread's extensions reload. Questions and dialogs that an extension opens SHALL appear in the window and their answers SHALL reach the extension.

#### Scenario: A view's backend runs in the runtime process

- **WHEN** a project extension registers a desktop view whose backend reports `process.pid`, and the view is opened in a thread
- **THEN** the frame shows the backend's pid, and that pid equals the thread's runtime process pid and differs from main's
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "an extension view's backend runs in the thread's runtime process"`

#### Scenario: A view's host action runs in main

- **WHEN** the view's frame asks the app to prepare a task draft whose text holds the pid its backend reported
- **THEN** the thread's composer holds that draft text
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "an extension view's host action runs in main with its runtime backend's data"`

#### Scenario: Reloading gives a view a new backend

- **WHEN** a view whose backend reports a random instance id is open, and the thread runs `/reload`
- **THEN** the view shows a different instance id with the same runtime pid
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "reloading a thread's extensions gives its view a new runtime backend"`

#### Scenario: A backend the runtime never activates times out in main

- **WHEN** main's view owner asks a runtime that never answers to activate a view backend, with the activation timeout set to one millisecond
- **THEN** the view is listed with an activation timeout error and has no connection
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/extension-view-owner.spec.ts -g "a view whose runtime never activates its backend fails with a timeout"`

#### Scenario: An extension's question is answered in the window

- **WHEN** a project extension's tool asks the user to pick an option, and the user picks "blue" in the window
- **THEN** the tool's result sent to the model is "blue"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "an extension's question in the runtime process is answered in the window"`

### Requirement: Runtime output reaches the app's log

The system SHALL forward what a runtime process writes to its standard output and standard error into the app's own output, with each line marked by the runtime it came from.

#### Scenario: An extension's log line shows with its runtime's mark

- **WHEN** a project extension's tool writes a marker line with `console.log` in a thread
- **THEN** the app's output holds the marker on a line that starts with `[pi-runtime`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "an extension's log line reaches the app's output marked with its runtime"`

### Requirement: Existing desktop flows keep working

The system SHALL keep send, stream, stop, thread switching, tools, extension views, questions, drafts, app restart and session leases working with pi in runtime processes.

#### Scenario: Send, stream, a tool and stop

- **WHEN** a message is sent and the model streams a reply, then calls a tool, then a second turn hangs and the user presses Stop
- **THEN** the streamed reply and the tool's row appear in the thread, and after Stop the thread is no longer running
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "send, stream, a tool and stop work through a runtime process"`

#### Scenario: Drafts, thread switching and an app restart

- **WHEN** a draft is typed in thread A, the user switches to thread B of another family and back, and the app restarts
- **THEN** A's draft and both threads' history are shown after each step, and a message sent in A after the restart gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "drafts, thread switching and an app restart work with runtime processes"`

#### Scenario: A session lease is held by the runtime process

- **WHEN** one pi-gui instance has a thread open and a second instance with another user data folder tries to open the same session
- **THEN** the lease file names the first instance's runtime process pid, not its main pid, and the second instance cannot open the thread until the first one quits
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/session-lease.spec.ts -g "a thread's lease is held by its runtime process and blocks a second pi-gui"`

#### Scenario: The desktop core suite passes

- **WHEN** the full desktop core Electron suite runs with pi in runtime processes
- **THEN** every test passes
- **Verified by:** `pnpm --dir apps/desktop run test:e2e:core`

### Requirement: A workspace sync keeps each thread's status

The system SHALL NOT change the status of a thread that is already in the catalog when it syncs a project's threads from disk, at launch, on window focus or on request. Only the runtime process that holds a thread SHALL set its status, and main SHALL set it to idle when no runtime can be running the thread. A thread that the sync adds to the catalog SHALL start idle unless the process that syncs holds it.

#### Scenario: The window regains focus while a thread waits on a question

- **WHEN** a thread's turn runs a tool that waits on a choice shown as a card, the window regains focus, and a sync of the thread's project then finishes
- **THEN** the thread is still shown as running and the card still offers "or type a reply below"
- **AND** when the user then types a reply in the composer and sends it, the card closes, the reply shows in the thread at once and not as a queued message, no error is shown, and the model's next request holds the tool's result followed by the reply
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-reply.spec.ts -g "a thread waiting on a question stays running when the window regains focus"`

### Requirement: The runtime releases extension view declarations it no longer needs

The runtime process SHALL hold no reference to an extension view declaration or its backend after the view is unregistered, after its thread's extensions reload, or after its generation is invalidated. Releasing a declaration SHALL dispose the backend host built from it. Activating a released declaration SHALL fail with the error "Desktop view declaration is unknown".

#### Scenario: Unregistering a view releases its declaration and backend

- **GIVEN** a runtime view host where one thread published views A and B in one generation, and B's backend host is active
- **WHEN** the thread publishes the same generation again with only view A
- **THEN** B's backend host is disposed, B's declaration is garbage collected, activating B fails with "Desktop view declaration is unknown", and A can still be activated
- **Verified by:** `pnpm --dir packages/pi-sdk-driver exec tsc -p tsconfig.json && node --test --test-name-pattern "unregistering a view releases its declaration and backend" packages/pi-sdk-driver/test/runtime-view-host.test.mts`

#### Scenario: Repeated reloads do not grow the held declarations

- **GIVEN** a runtime view host in one family process
- **WHEN** one thread reloads 20 times, each time publishing one view under a new generation and activating its backend, once with an invalidation before each new generation and once without it
- **THEN** in both runs only the latest declaration is still alive after garbage collection, and the 19 older backend hosts are disposed
- **Verified by:** `pnpm --dir packages/pi-sdk-driver exec tsc -p tsconfig.json && node --test --test-name-pattern "repeated reloads do not grow the held declarations" packages/pi-sdk-driver/test/runtime-view-host.test.mts`

#### Scenario: Invalidating a generation releases its declarations

- **GIVEN** a runtime view host where two threads each published one view under their own generation, and both backends are active
- **WHEN** the first thread's generation is invalidated
- **THEN** the first thread's declaration is garbage collected and activating it fails with "Desktop view declaration is unknown", while the second thread's view can still be activated
- **Verified by:** `pnpm --dir packages/pi-sdk-driver exec tsc -p tsconfig.json && node --test --test-name-pattern "invalidating a generation releases its declarations" packages/pi-sdk-driver/test/runtime-view-host.test.mts`
