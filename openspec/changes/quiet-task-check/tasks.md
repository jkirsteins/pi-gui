## 0. Start

- [ ] 0.1 Read `design.md` first and use its names. Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once, then `pnpm --filter @pi-gui/desktop run build:deps`, because the unit tests need the wasm package. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. The selection and the rule (Decisions 1 to 6)

- [ ] 1.1 Write `apps/desktop/tests/unit/last-own-write.spec.ts`. See it fail. Implement Decision 3.
- [ ] 1.2 Write the tests of `apps/desktop/tests/unit/silence-watch.spec.ts` that "Scenario checks" names, Give `createSilenceWatch` a host whose `facts()` returns raw facts built in the test: a `DesktopAppState` made from `createEmptyDesktopAppState()` with workspaces, sessions, child links, orchestration children, workflows, MCP waits and merge queue lanes, and the two lookups. Never build a `WatchedWork` in these tests, so that each one runs the real `watchedWork`. `apps/desktop/tests/unit/thread-groups.spec.ts` shows how to build a task worktree and a workflow ("a workflow's subtask lead nests under the workflow and has its own pills"). Change a status, `noticeDue`, `archivedAt`, an MCP wait or a queue step in that state, not in a result. The clock is fake. It starts 11 minutes before minute 0, with a check every minute, and the watched work first appears in the state at minute 0. `read` and `save` use the real `silence-watch-store.ts` on a file in a new temporary folder. For a restart, make a second watch on the same file. See them fail.
- [ ] 1.3 Implement Decisions 1, 2, 4 and 6 in `silence-watch.ts`, and Decision 5 in `silence-watch-store.ts`.

## 2. The instructions (Decision 7)

- [ ] 2.1 Write "the message and both instructions ask for a check" in `silence-watch.spec.ts`. It reads `plugins/lifecycle/prompts/lead.md` from disk and calls `workflowAgentInstructions`. See it fail, then add both texts. Run `pnpm --dir plugins/lifecycle test` and `apps/desktop/tests/unit/workflow-agent.spec.ts`.

## 3. The mark (Decision 9)

- [ ] 3.1 In `crates/pi-client-core/tests/thread_marks.rs`, add `(Facts::STALLED, Mark::Stalled)` after the pause in `a_row_shows_the_first_mark_that_applies`, and add `Mark::Stalled` to `waiting_and_running_rows_count_as_active`. In `apps/desktop/tests/unit/thread-groups.spec.ts`, write "a stalled task shows above running work". See them fail.
- [ ] 3.2 Implement Decision 9 in Rust, TypeScript, the sidebar row, the pill and the styles. Run `cargo test --locked -p pi-client-core -p pi-client-wasm -p pi-remote-core` and the whole `thread-groups.spec.ts`.

## 4. The notification (Decision 8)

- [ ] 4.1 In `apps/desktop/tests/unit/thread-notifier.spec.ts`, write "a stalled task notifies the thread the user can write in". Pass a `WatchedWork` whose lead and recipient differ for the subtask. See it fail, then implement Decision 8.

## 5. The running app (Decisions 2, 4 and 10)

- [ ] 5.1 Write `apps/desktop/tests/core/silence-watch.spec.ts` with `startStopWorkRig`, `makeLifecycleTaskWorktree`, `createChild` and `blockingCommand` from `apps/desktop/tests/helpers/stop-work-rig.ts`, and `PI_APP_NOTIFICATION_LOG_PATH`. Add the hook of Decision 10 and its helper. Add a `test:core:silence-watch` script to `apps/desktop/package.json`, like the one of `thread-activity-line`. See the test fail.
- [ ] 5.2 In `apps/desktop/tests/core/epic-workflow.spec.ts`, write "a silent workflow subtask is reported in the running app". Its setup is in that file: `setup({ storeTool: true, notificationLogPath })`, `approveWorkflow`, `expandWorkflow` and `leadOf`. Wait for the card "About: Which store?", then select another thread with `createNamedThread`. To answer, select the workflow thread and pick "Pick Disk" with `answerCard`. Go on with the check from the time of the last one. In the notification log, count only the entries with "Task stalled". See the test fail.
- [ ] 5.3 Wire the host in `app-store.ts` and `main.ts` as Decisions 2, 4 and 5 say. Pass raw facts only: no status, wait, role or archive check goes in `app-store.ts`. Run both scenarios.
- [ ] 5.4 Look at a screenshot of the stalled mark on the row and on the pill, in light and dark mode.

## 6. Finish

- [ ] 6.1 Run every command under "Scenario checks" and the baseline checks in `docs/ci-baseline.md`. Review the diff for unused code. Commit and push.

## Scenario checks

### silence-watch

#### Only a thread's own entries count as activity

- The last own entry is found behind entries that others wrote: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/last-own-write.spec.ts --grep "the last own entry is found behind entries that others wrote"`

#### A silent workflow subtask is reported to the workflow thread

- A subtask is silent only when its whole group is: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/silence-watch.spec.ts --grep "a subtask is silent only when its whole group is"`

#### A silent worker of a regular task is reported to the task's lead

- A stuck worker is reported, and an idle worker and the lead are not: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/silence-watch.spec.ts --grep "a stuck worker is reported, and an idle worker and the lead are not"`

#### Work that waits on purpose is not reported

- Each kind of wait keeps the watch quiet: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/silence-watch.spec.ts --grep "each kind of wait keeps the watch quiet"`

#### Two messages, then the user is told once

- The count runs up, stops, and starts again after activity: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/silence-watch.spec.ts --grep "the count runs up, stops, and starts again after activity"`
- Work that ends loses its stalled mark: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/silence-watch.spec.ts --grep "work that ends loses its stalled mark"`

#### A restart neither repeats a message nor loses a silent period

- The watch goes on after a restart: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/silence-watch.spec.ts --grep "the watch goes on after a restart"`
- Threads that go on by themselves get time after a start or a sleep: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/silence-watch.spec.ts --grep "threads that go on by themselves get time after a start or a sleep"`

#### The message tells the recipient to judge for itself

- The message and both instructions ask for a check: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/silence-watch.spec.ts --grep "the message and both instructions ask for a check"`

#### The running app reports and marks silent work

- A worker stuck in a command is reported in the running app: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/silence-watch.spec.ts --grep "a worker stuck in a command is reported in the running app"`
- A silent workflow subtask is reported in the running app: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/epic-workflow.spec.ts --grep "a silent workflow subtask is reported in the running app"`

### desktop-notifications

#### A stalled task notifies once

- The stalled notification goes to the thread the user can write in: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts --grep "a stalled task notifies the thread the user can write in"`

### sidebar-child-activity

#### Status marks follow a fixed priority

- Priority between own and nested states: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "status mark priority with nested threads"`
- Rows without nested threads behave as before: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a thread with an open question is marked as waiting, ahead of running"`
- A finished task's row is never marked waiting: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a finished task's row is never marked waiting"`
- A collapsed busy parent shows one mark on the real sidebar: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/sidebar-child-activity.spec.ts --grep "a collapsed busy parent shows one mark"`
- A stalled task shows above running work: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a stalled task shows above running work"`
