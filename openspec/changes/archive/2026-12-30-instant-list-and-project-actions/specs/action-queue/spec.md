## MODIFIED Requirements

### Requirement: Slow work runs outside the app-wide action queue

Main SHALL run the slow part of an archive, fork, skill toggle, runtime reload and worktree removal outside the app-wide action queue. While a slow part runs, other queued actions from any window and from the phone SHALL run and answer. Except for a fork, the action SHALL queue again to apply its final state, and its answer SHALL stay the same. A fork SHALL answer before its slow part starts.

#### Scenario: An archive held in its run stop leaves Start thread and a model pick free

- **WHEN** a project has the threads A and B, slow steps are held, and A is archived through `piApp.archiveSession`
- **AND** main reports that a slow step is held
- **THEN** `piApp.startThread` for a local thread with the prompt "while archiving" answers within 150 ms, and its answer has the active view "thread-start" and a running start with that prompt
- **AND** `piApp.setSessionModel` for B with the other seeded model answers within 2 seconds, and main's state shows B with that model, while the slow step is still held
- **AND** after the hold is released, the archive answers and main's state shows A archived
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/slow-work-outside-queue.spec.ts -g "an archive held in its run stop leaves start thread and a model pick free"`

#### Scenario: Fork, skill toggle, worktree removal and runtime reload leave the queue free

- **WHEN** a git project has a thread with one exchange, a skill, and slow steps are held
- **AND** each of these actions is started in turn through `piApp`: a fork of the thread into a new worktree, a skill toggle, a runtime reload, and the removal of the fork's worktree
- **THEN** the fork answers while its slow step is held, with a starting thread in its state
- **AND** for each action, main reports that a slow step is held, and `piApp.setSessionModel` for the thread answers within 2 seconds while it is held
- **AND** after the hold is released, the fork thread exists and is no longer starting, and the other actions answer: the skill shows as disabled, the reload answers without an error, and the worktree's folder no longer exists and main's state marks its row `worktreeRemoved`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/slow-work-outside-queue.spec.ts -g "fork, skill toggle, worktree removal and runtime reload leave the queue free"`

#### Scenario: A phone archive of a thread that is still archiving is refused at once

- **WHEN** a phone is paired, slow steps are held, and the desktop archives thread A through `piApp.archiveSession`
- **AND** main reports that a slow step is held
- **THEN** a phone `archive` command for A gets a `command_result` within 2 seconds with `ok` false and an error that contains "The thread is archived", while the slow step is still held
- **AND** after the hold is released, the desktop archive answers and A is archived
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone archive of a thread that is still archiving is refused at once"`
