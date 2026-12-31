## ADDED Requirements

### Requirement: A fork opens at once and shows its setup inline

Main SHALL list a fork as a starting thread, titled like its source thread, before any setup step, and show it in the asking window. The setup, a failure and Dismiss SHALL work as for a started thread. The fork SHALL send no message and get no auto title. When setup ends, each window still showing it SHALL show the fork with its history; a window that moved on SHALL stay where it is. The fork SHALL keep the starting thread's id.

#### Scenario: A fork into a slowed worktree opens at once, then shows its history

- **WHEN** a git project has a thread with two exchanges, a `post-checkout` hook in the project makes `git worktree add` take 2 seconds, and the user forks from the first reply into the Worktree environment
- **THEN** within 150 ms of the click on "Fork thread" the dialog is gone, and the sidebar has a `[data-testid="thread-start-row"]` under the project, marked active, with the source thread's title
- **AND** while the hook runs, `[data-testid="thread-start"]` shows the step "Creating worktree" with `data-state="running"`, no prompt block and no button named "Dismiss"
- **AND** after setup the same window shows the composer, empty, and the first exchange, and not the second one
- **AND** the selected thread's workspace and session ids together equal the starting thread's id, its title is the source thread's title, it is in a worktree of the project, the sidebar has no starting thread, and the model got no new request
- **WHEN** the user opens the source thread, forks from its first reply into the Worktree environment again, and selects the source thread while the hook runs
- **THEN** when the sidebar has no starting thread any more, the source thread is still selected and shows both exchanges, and the second fork is listed under the project with the id of its starting thread
- **AND** when the user opens the second fork, it shows the first exchange and not the second one
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/fork-from-message.spec.ts -g "a fork into a slowed worktree opens at once, then shows its history"`

#### Scenario: A fork whose setup fails shows the error in the starting thread and leaves no worktree

- **WHEN** a git project has a thread with one exchange, a test hook in main makes the next fork call to the pi driver fail with "forced session failure", and the user forks from the reply into the Worktree environment
- **THEN** the dialog is gone, and `[data-testid="thread-start"]` shows the step "Starting pi" with `data-state="failed"` and an alert that contains "forced session failure"
- **AND** `git worktree list` in the project lists only the project, the project has no `pi/*` branch, and the folder of the starting thread does not exist
- **WHEN** the user clicks Dismiss
- **THEN** the sidebar has no starting thread, and the source thread is still listed with its exchange
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/fork-from-message.spec.ts -g "a fork whose setup fails shows the error in the starting thread and leaves no worktree"`
