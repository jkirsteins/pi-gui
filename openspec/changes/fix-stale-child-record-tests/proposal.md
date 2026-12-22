# Proposal

## Why

Since PR #151, main sends no full child records (`orchestrationChildren`) to the window. Many core tests still read `orchestrationChildren` from the window state, which is now always empty, so they fail on `jk` or pass without checking anything. One more test reads thread messages from the window's queued list, which since the change "every thread message steers" never holds them. The app behaves correctly: the tests read the wrong source (backlog task TASK-395).

## What Changes

- Add two main-process test hooks, only in test mode: `orchestrationChildren()` returns main's full child records, and `queuedMessages(sessionRef)` returns main's whole queue of a thread, thread messages included. Add a test helper for each in `apps/desktop/tests/helpers/electron-app.ts`.
- Core tests that read only link fields (id, parent and child refs, title, status) read `childThreadLinks` from the window state instead of `orchestrationChildren`.
- Core tests that read fields only main holds (goal, transcript, latest transcript, evidence, notice marker, source tool call) read main's records through the new hook.
- The turn-gate test "follow-ups held at the gate all arrive in order" waits for the last follow-up in main's queue through the new hook, and gives the child 30 s to go idle.
- Each test keeps comparing the same fields and values it compared before.
- What the window receives does not change. The app's behaviour does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ui-state-persistence`: the scenario "Children in an older ui-state file move into the child store" says that the goals are read from main's child records through the test hook. The quit scenario keeps its words, which already name `orchestrationChildren` in the app state; its test reads main's records through the hook (see design.md, Decisions 4).
- `turn-slots`: the requirement "An agent start over the limit waits visibly at the gate" gets the scenario "Follow-ups held at the gate all arrive in order", backed by the existing turn-gate test.
- `window-state-payload`: a new requirement says where tests read child data that the window does not get, with one scenario that runs the fixed tests no other scenario covers.

## Impact

- `apps/desktop/electron/main.ts`: two entries in the existing test-mode `__PI_APP_TEST_HOOKS` block.
- `apps/desktop/tests/helpers/electron-app.ts`, `apps/desktop/tests/helpers/stop-work-rig.ts`.
- Core specs: `ui-state-persistence`, `turn-gate`, `same-project-thread-messages`, `child-parent-flag`, `orchestration-runtime-tools`, `parallel-streaming`, `runtime-process`, `thread-hierarchy-archive`, `turn-changes-main-block`.
- Out of scope: the perf-lane test `tests/perf/parallel-children-profile.spec.ts`, which also reads child records from the window. It stays as it is.
- No product code path changes outside test mode.
