## Why

A lifecycle task can stay in Build for hours. Its thread's status line says only `Stage: Build`. The user cannot tell if the task moves or goes in circles. The lifecycle and git already hold facts that answer this: when the stage started, which scenario checks passed on the current code, when the last commit was, and how many times the lead tried the gate. Facts from gates and git are trustworthy. Agent self-report is not. This is the first slice of epic TASK-435 (backlog task TASK-435.1).

## What Changes

- The task state records when the current stage started (`stageEnteredAt`) and the time of each gate try in that stage (`gateTries`). A stage change resets both.
- Each check run in the check ledger records when it ran (`at`). Old runs without `at` still count.
- A new module `plugins/lifecycle/src/progress.ts` builds one progress line from these facts. It reads files and runs only cheap `git` commands. It never runs a scenario check and never calls a model.
- The thread's status line (the "dock") shows the progress line instead of the bare `Stage: <label>`. The usage warning stays first.
- In build or later, the line shows how many scenarios pass on the current code out of the total, and how old that result is. Before any recorded run on the current code it says "not known yet".
- The line shows the time in stage, the time since the last commit, the gate tries in the current stage, and the quiet time (time since the newest of these facts). Quiet time is a plain fact, never a warning.
- When the same scenario check failed on 3 or more different code versions with no pass since, the line names that check, as information.
- The line refreshes once a minute while the thread is open, and after each `set_stage` and `check_gate` call. The timer stops when the session shuts down.

Not changing: no check runs to measure progress. Nothing stops, pauses or messages a run. The line is not added to the "Task state" message or to any prompt. Worker check runs are not recorded here (TASK-431.1). Roll-up to the sidebar, the lead row and the epic panel is TASK-435.2. The "what it is doing now" line is TASK-435.3.

## Capabilities

### New Capabilities

- `task-progress`: the facts-based progress line in a lifecycle thread's status line, the facts it rests on, and how it refreshes.

### Modified Capabilities

None.

## Impact

- `plugins/lifecycle/src/progress.ts` (new), `src/state.ts`, `src/ledger.ts`, `src/gates.ts`, `extensions/lifecycle.ts`.
- New tests: `plugins/lifecycle/test/progress.test.ts`, `plugins/lifecycle/test/lifecycle-progress.test.ts`.
- Existing tests that assert a status line of exactly `Stage: <label>` are updated to match the new line.
- No new dependency. No change to the desktop app.
