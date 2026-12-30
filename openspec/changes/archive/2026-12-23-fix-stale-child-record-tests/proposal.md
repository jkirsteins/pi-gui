# Proposal

## Why

Since PR #151, main sends no full child records (`orchestrationChildren`) to the window. Many core tests still read `orchestrationChildren` from the window state, which is now always empty, so they fail on `jk` or pass without checking anything. One more test reads thread messages from the window's queued list, which since the change "every thread message steers" never holds them. The app behaves correctly there: the tests read the wrong source (backlog task TASK-395).

Fixing those tests showed more failures on `jk`. The user asked to fix them in this change too:

1. The state-owner guard test fails: the worktree tracker (commit 23040b25) writes `tracked-worktrees.json` with the shared atomic writer, but the guard does not list it as an owner.
2. Four runtime-process tests fail: they still click question-card buttons and read the command from the card, but the card was redesigned (TASK-417). Options are now checkboxes answered with Send, and the question body is in the transcript record.
3. Three tests fail now and then:
   - "a parent stops a child mid-tool-call and then archives it": an app bug in the driver. After a stop, main can hear "running" again for about 250 ms, so the archive skips the child.
   - The two task-done-stand-down tests: two test races. One test types before the window shows the lead. The Start thread helper clicks a button that is still moving in the first moments after New thread opens.
4. The repository checks fail:
   - `pnpm lint` crashes: ESLint runs out of the default 4 GB V8 heap. With more heap it needs about 5 GB and reports 10 errors.
   - `pnpm format:check` reports 52 files on b78a056b. Forty of them are OpenSpec Markdown, where Prettier's rewrite changes the meaning.

## What Changes

- Add two main-process test hooks, only in test mode: `orchestrationChildren()` returns main's full child records, and `queuedMessages(sessionRef)` returns main's whole queue of a thread, thread messages included. Add a test helper for each in `apps/desktop/tests/helpers/electron-app.ts`.
- Core tests that read only link fields (id, parent and child refs, title, status) read `childThreadLinks` from the window state instead of `orchestrationChildren`.
- Core tests that read fields only main holds (goal, transcript, latest transcript, evidence, notice marker, source tool call) read main's records through the new hook.
- The turn-gate test "follow-ups held at the gate all arrive in order" waits for the last follow-up in main's queue through the new hook, and gives the child 30 s to go idle.
- Each test keeps comparing the same fields and values it compared before.
- The worktree tracker builds its own file path from the user data folder. The state-owner guard lists it as an owner of the atomic writer and of the name `tracked-worktrees.json`, and rejects that name elsewhere.
- The four runtime-process question tests answer with `answerCard`, and the forced-git test reads the command and folder from the question record.
- Driver: `cancelCurrentRun` sends its idle update through the session's event queue and returns only after it is sent, so it reaches main after every update the stopped run queued before.
- task-done-stand-down: `moveToDone` waits for the lead's transcript before typing. `startThreadFromSurface` clicks Start thread only after the button has stopped moving.
- `pnpm lint` runs ESLint with an 8 GB heap, and the 10 lint errors are fixed in the tests that have them.
- `.prettierignore` leaves out `openspec/**/*.md`. The other files that `pnpm format:check` lists are reformatted in a commit of their own.
- What the window receives does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ui-state-persistence`: the quit scenario and the migration scenario say that the test reads the child records from main through the test hook.
- `turn-slots`: the requirement "An agent start over the limit waits visibly at the gate" gets the scenario "Follow-ups held at the gate all arrive in order", backed by the existing turn-gate test.
- `window-state-payload`: a new requirement says where tests read child data that the window does not get, with one scenario that runs the fixed tests no other scenario covers.
- `worktree-cleanup`: a new requirement says only the worktree tracker owns `tracked-worktrees.json`, checked by the state-owner guard.
- `git-force-guard`: the forced-command scenario says that the card offers the choices and the question record shows the command and folder.
- `child-thread-control`: Stop leaves no older "running" update after its idle one. There is a new driver scenario, and the stop-then-archive check runs 5 times.
- `task-stages`: the two stand-down checks run 5 times each.
- `repo-checks`: the formatting requirement leaves out OpenSpec Markdown, and a new requirement says `pnpm lint` finishes and passes.

## Impact

- `apps/desktop/electron/main.ts`: two entries in the existing test-mode `__PI_APP_TEST_HOOKS` block.
- `apps/desktop/electron/platform/worktrees/worktree-tracking.ts`, `apps/desktop/electron/application/app-store.ts` (the tracker's constructor argument and one log line), `scripts/state-owner-boundary.test.mjs`.
- `packages/pi-sdk-driver/src/session-supervisor.ts` (`cancelCurrentRun`) and a new driver test.
- Test helpers: `electron-app.ts`, `stop-work-rig.ts`.
- Core specs: `ui-state-persistence`, `turn-gate`, `same-project-thread-messages`, `child-parent-flag`, `orchestration-runtime-tools`, `parallel-streaming`, `runtime-process`, `thread-hierarchy-archive`, `turn-changes-main-block`, `task-done-stand-down`. Unit spec: `worktree-tracking`.
- Repository checks: root `package.json` (`lint` script), `.prettierignore`, `docs/ci-baseline.md`, the files with lint errors, and the files Prettier reformats.
- Out of scope: the perf-lane test `tests/perf/parallel-children-profile.spec.ts`, which also reads child records from the window. It stays as it is.
