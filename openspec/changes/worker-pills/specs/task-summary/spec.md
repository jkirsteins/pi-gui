## MODIFIED Requirements

### Requirement: A task thread shows its task, stage and pull requests

For a task thread, WORK SHALL show the backlog task ID and the stage from the task lead's title (`[Stage] <ID>: <task>`). The lead is the selected thread or its nearest parent whose title has a stage. A row with no value SHALL be left out. PULL REQUESTS SHALL list each pull request in stored order as `<repository> #<number>` with its state: Open, Draft, Merged or Closed. A click on one SHALL open its URL. All threads of a task SHALL show the same task, stage and pull requests.

#### Scenario: A task lead shows its task, stage and pull requests

- **WHEN** the app with the built-in lifecycle has a git project with a committed `openspec/config.yaml` on branch `main`, a fake `gh` on `PATH` answers `gh pr list` with `acme/widgets` #7 as MERGED and #8 as OPEN with `isDraft` true, the user starts a Worktree thread with the prompt "Ship it", the test writes the task state `{"stage":"build","taskName":"Ship it","backlogTask":"TASK-77","change":"ship-it"}`, the user sends a second message so the lifecycle names the thread "[Build] TASK-77: Ship it", and the user opens the card with the Light appearance and then with the Dark appearance, and clicks `acme/widgets #8`
- **THEN** ENVIRONMENT shows "Worktree", the project's folder name, and the branch and worktree name of the thread's worktree record in `window.piApp.getState()`; WORK shows "TASK-77" and "Build"; PULL REQUESTS lists exactly `acme/widgets #7` "Merged" and then `acme/widgets #8` "Draft"; the system is asked to open `https://github.com/acme/widgets/pull/8` and nothing else; and the test writes `.artifacts/task-summary/task-thread-light.png` and `.artifacts/task-summary/task-thread-dark.png` with the card open, and fails if either file is missing or is not a PNG
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a task lead shows its task, stage and pull requests"`

#### Scenario: A worker shows its lead's task facts

- **WHEN** in the task of the scenario above, the lead starts a worker with the brief "Role: implementer | Effort: low | Task: Ship it", the card is open on the lead, and the user selects the worker from the keyboard by focusing its "Implementer" pill and pressing Enter, and opens the card again
- **THEN** selecting the worker closes the card, and the worker's card shows "TASK-77", "Build", and the same two pull requests in the same order and states
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a worker shows its lead's task facts"`
