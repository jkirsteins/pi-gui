# thread-setup Specification

## Purpose

TBD - created by archiving change instant-new-thread-start. Update Purpose after archive.

## Requirements

### Requirement: A started thread opens at once and shows its setup inline

A desktop start SHALL register the thread before any setup step, and main SHALL answer at once. The window SHALL show the starting thread, selected in the sidebar as "New thread" under its project. Its view SHALL show the prompt and the steps in order, running ones in progress and finished ones with their time. Its row SHALL reopen the view. When setup ends, main SHALL send the first message once and start the auto title, and then each window showing it SHALL show the real thread.

#### Scenario: A held Worktree start opens at once with its steps, then the thread opens and gets its reply

- **WHEN** the desktop app runs with a scripted model that answers title requests with "Thread title" and other requests with "Start reply", in a git project, and New thread shows Start thread enabled
- **AND** the test then creates the runtime start gate file (`PI_APP_TEST_RUNTIME_START_GATE`), so pi for a new thread does not report ready
- **AND** the user picks Worktree, types "Say hello" and clicks Start thread
- **THEN** while the gate file exists, the New thread prompt is gone, the sidebar has a row `[data-testid="thread-start-row"]` titled "New thread" under the project that is marked active, and the window shows `[data-testid="thread-start"]` with the text "Say hello"
- **AND** its step rows read, in this order, "Checking extension flags", "Creating worktree", "Loading worktree" and "Starting pi"; the first three have `data-state="done"` and show a time that matches `/^\d+ ms$|^\d+\.\d s$/`, and "Starting pi" has `data-state="running"`; the view has no button named "Dismiss"
- **AND** after the user clicks New thread in the sidebar and then the starting thread's row, `[data-testid="thread-start"]` shows again
- **WHEN** the test removes the gate file
- **THEN** the same window shows the conversation composer, the transcript has exactly one user message "Say hello" and the reply "Start reply"
- **AND** the selected thread's sidebar row is titled "Thread title", and the sidebar has no `[data-testid="thread-start-row"]`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-start.spec.ts -g "a held worktree start opens at once with its steps, then the thread opens and gets its reply"`

### Requirement: A failed setup stays in the thread with its error

When a setup step fails, the starting thread SHALL stay listed and SHALL be marked failed. Its view SHALL show the prompt, the failed step marked failed, and the error in an alert. The app SHALL show the error nowhere else and SHALL send no message. A Dismiss button in the view SHALL remove the starting thread, and the window SHALL then show New thread. A running starting thread SHALL have no Dismiss button.

#### Scenario: A Worktree start that cannot create its worktree shows the error in the thread until dismissed

- **WHEN** the desktop app runs with a scripted model in a git project, the file `.git/worktrees` exists so that `git worktree add` fails, and the user picks Worktree, types "Say hello" and clicks Start thread
- **THEN** the window shows `[data-testid="thread-start"]` with the text "Say hello", its step row "Creating worktree" has `data-state="failed"`, and an alert in it contains "worktree add"
- **AND** the sidebar's `[data-testid="thread-start-row"]` has `data-state="failed"`, the page has no `[data-testid="composer-error-banner"]`, and the scripted model got no request that contains "Say hello"
- **WHEN** the user clicks Dismiss in the starting thread's view
- **THEN** the sidebar has no `[data-testid="thread-start-row"]` and the New thread prompt shows
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-start.spec.ts -g "a worktree start that cannot create its worktree shows the error in the thread until dismissed"`

### Requirement: Setup ends cleanly whichever step fails

The pi session SHALL be created with the start's session id, so the thread keeps the start's id. A failed step SHALL leave the start failed with the error on that step, send nothing and hand over to no window. A failure before the session exists SHALL also remove the start's worktree. A failed "Opening thread" step SHALL keep the created session. A start whose steps all succeed SHALL send its first message once while it is still listed, then hand over, then leave the list.

#### Scenario: A failed step leaves the start failed and cleans up, and a finished start sends before it hands over

- **WHEN** the start runner runs with a fake workspace host that records every call in order, for a Worktree start of project P1 with the prompt "Hi", and the fake's session creation rejects with the error "session failed"
- **THEN** the start's record has status `failed` and error "session failed"; its steps are `flags`, `worktree` and `load` with state `done`, then `session` with state `failed`, and each has a `durationMs` of 0 or more
- **AND** the fake records exactly one `destroyWorktree`, whose path is the start's `workspaceId` and whose branch name is the one `createWorktree` got; it records no message sent and no hand-over; and the record is still in the start list
- **WHEN** the runner runs for a Local start of P1 with the prompt "Again" while the fake's `refreshState` rejects with the error "list failed"
- **THEN** the fake records exactly one `refreshState` call; the record has status `failed` and error "list failed", and its steps are `flags` and `session` with state `done`, then `publish` with state `failed`; the fake records no message sent and no hand-over; and the record is still in the start list
- **WHEN** the runner runs for a Local start of P1 with the prompt "Go" and every call of the fake succeeds
- **THEN** the fake's `createSession` got the start's session id
- **AND** the fake records, in this order: one `refreshState`, the message "Go" sent once to a ref whose `sessionKey` equals the start's id, the hand-over with the start's id and that ref, and the start's removal from the list
- **AND** the start was still in the start list when the message was sent
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-start.spec.ts -g "a failed step leaves the start failed and cleans up, and a finished start sends before it hands over"`

### Requirement: The time of each setup step is recorded

When a start ends, main SHALL write one line to its standard output: `[thread-start] ` followed by JSON with `environment`, `outcome` (`done` or `failed`), `totalMs` and `steps`, a list of `{ "id", "ms" }` in the order the steps ran. A Local start SHALL run the steps `flags`, `session` and `publish`. A Worktree start SHALL run `flags`, `worktree`, `load`, `session` and `publish`.

#### Scenario: A Local and a Worktree start record the time of each step

- **WHEN** the desktop app runs with a scripted model in a git project, and the user starts a Local thread with the prompt "Local start" and then a Worktree thread with the prompt "Worktree start", and each thread's reply shows
- **THEN** main's standard output has exactly two `[thread-start]` lines, both with outcome `done`
- **AND** the Local line has the step ids `flags`, `session`, `publish` and the Worktree line has `flags`, `worktree`, `load`, `session`, `publish`, in this order, each with a whole `ms` of 0 or more, and each line's `totalMs` is at least the sum of its steps' `ms`
- **AND** the test prints both lines' step times as a table
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-start.spec.ts -g "a local and a worktree start record the time of each step"`
