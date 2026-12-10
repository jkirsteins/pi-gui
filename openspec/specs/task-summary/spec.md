# task-summary Specification

## Purpose

Defines the task summary card that opens from the topbar of a thread: which facts it shows for a plain thread, a lifecycle task lead and a task worker, how it tells unknown pull requests from no pull request, and how its changed-files count matches the Changes tool.

## Requirements

### Requirement: The topbar opens a task summary card

The topbar of a selected thread SHALL show a "Task summary" button that opens a card under it. A second click, Escape, a click outside the card, and selecting another thread SHALL close the card. The card SHALL show ENVIRONMENT (Environment "Local" or "Worktree", Repository, Branch, and Worktree for a worktree thread) and CHAT. Only a task thread, which runs in a worktree of a project with `openspec/config.yaml`, SHALL show WORK and PULL REQUESTS. A plain thread SHALL show neither.

#### Scenario: A plain thread shows its environment and chat only

- **WHEN** the app has a git project without `openspec/config.yaml` on branch `main`, the user starts a Local thread in it, clicks the "Task summary" button, clicks the button a second time, clicks it again, presses Escape, clicks it again, clicks the transcript outside the card, and opens the card once more with the Light appearance and once with the Dark appearance
- **THEN** after each click on the button the card is open and the button has `aria-expanded="true"`, and after the second click, Escape and the outside click the card is gone and the button has `aria-expanded="false"`; the open card shows ENVIRONMENT with "Local", the project's folder name and "main", shows CHAT, and has no WORK and no PULL REQUESTS section; and the test writes `.artifacts/task-summary/plain-thread-light.png` and `.artifacts/task-summary/plain-thread-dark.png` with the card open, and fails if either file is missing or is not a PNG
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a plain thread shows its environment and chat only"`

### Requirement: Chat facts show cost and turns

The CHAT section SHALL show a Cost row and a Turns row. Cost SHALL be the thread's total cost as `$` with two decimals, and "Subscription" when the provider bills through a subscription. Turns SHALL be the number of user messages in the thread's transcript.

#### Scenario: Cost, subscription and turns

- **WHEN** the user sends two messages in a plain thread and each gets a reply, the thread's usage then reports a total cost of 1.5 that is not a subscription, the user opens the card, and the usage then reports a subscription
- **THEN** the Turns row shows "2", the Cost row first shows "$1.50", and then shows "Subscription" while the card stays open
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "cost, subscription and turns"`

### Requirement: A task thread shows its task, stage and pull requests

For a task thread, WORK SHALL show the backlog task ID and the stage from the task lead's title (`[Stage] <ID>: <task>`). The lead is the selected thread or its nearest parent whose title has a stage. A row with no value SHALL be left out. PULL REQUESTS SHALL list each pull request in stored order as `<repository> #<number>` with its state: Open, Draft, Merged or Closed. A click on one SHALL open its URL. All threads of a task SHALL show the same task, stage and pull requests.

#### Scenario: A task lead shows its task, stage and pull requests

- **WHEN** the app with the built-in lifecycle has a git project with a committed `openspec/config.yaml` on branch `main`, a fake `gh` on `PATH` answers `gh pr list` with `acme/widgets` #7 as MERGED and #8 as OPEN with `isDraft` true, the user starts a Worktree thread with the prompt "Ship it", the test writes the task state `{"stage":"build","taskName":"Ship it","backlogTask":"TASK-77","change":"ship-it"}`, the user sends a second message so the lifecycle names the thread "[Build] TASK-77: Ship it", and the user opens the card with the Light appearance and then with the Dark appearance, and clicks `acme/widgets #8`
- **THEN** ENVIRONMENT shows "Worktree", the project's folder name, and the branch and worktree name of the thread's worktree record in `window.piApp.getState()`; WORK shows "TASK-77" and "Build"; PULL REQUESTS lists exactly `acme/widgets #7` "Merged" and then `acme/widgets #8` "Draft"; the system is asked to open `https://github.com/acme/widgets/pull/8` and nothing else; and the test writes `.artifacts/task-summary/task-thread-light.png` and `.artifacts/task-summary/task-thread-dark.png` with the card open, and fails if either file is missing or is not a PNG
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a task lead shows its task, stage and pull requests"`

#### Scenario: A worker shows its lead's task facts

- **WHEN** in the task of the scenario above, the lead starts a worker with the brief "Role: implementer | Effort: low | Task: Ship it", the card is open on the lead, and the user selects the worker in the sidebar and opens the card again
- **THEN** selecting the worker closes the card, and the worker's card shows "TASK-77", "Build", and the same two pull requests in the same order and states
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a worker shows its lead's task facts"`

### Requirement: Unknown pull requests never look like no pull request

When the app does not know a task thread's pull requests, the PULL REQUESTS section SHALL show "Unknown" and SHALL carry `data-state="unknown"`. When the app is sure the task has none, it SHALL show "No pull request" and carry `data-state="none"`. A section with pull requests SHALL carry `data-state="listed"`.

#### Scenario: Unknown and none look different

- **WHEN** a fake `gh` exits 1 for every command whose `--head` branch starts with `pi/unknown-pr-task-`, answers `[]` to every other `gh pr list`, and logs each call; the user starts Worktree threads with the prompts "Unknown PR task" and "No PR task" in a project with a committed `openspec/config.yaml`; and the log holds a `pr list` call for each branch
- **THEN** the card of "No PR task" shows "No pull request" with `data-state="none"`, the card of "Unknown PR task" shows "Unknown" with `data-state="unknown"`, neither card shows the other's text, neither card has a task row or a stage row because neither thread's title carries them, and the test writes `.artifacts/task-summary/pull-requests-none.png` and `.artifacts/task-summary/pull-requests-unknown.png` with the card open, and fails if either file is missing or is not a PNG
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "unknown and none look different"`

### Requirement: Changed files are counted against the task's base branch

For a task thread, WORK SHALL show the number of changed files and the added and removed lines between the task's base and the worktree's last commit. This SHALL be the comparison the Changes tool shows in its Branch scope with that base. Uncommitted changes SHALL not count. The card SHALL name the base. An "Open Changes" button SHALL open the Changes tool on the Branch scope with that base.

#### Scenario: Files changed match the Changes tool

- **WHEN** in a task worktree started from a project on `main` without a remote, the test commits a new file `a.txt` with 3 lines and changes the one line of `README.md`, then writes an uncommitted file `scratch.txt`, the user opens the card and clicks "Open Changes"
- **THEN** the card shows "2 files", "+4", "-1" and "main"; the side panel shows the Changes tool on the Branch scope with the base field set to "main" and the line totals "+4" and "-1"; and `scratch.txt` is counted in neither
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "files changed match the changes tool"`

### Requirement: The task base follows the lifecycle

The task's base SHALL be `base` from the worktree's `openspec/lifecycle.json` when it sets one, and otherwise the branch the primary checkout is on. The app SHALL compare with `origin/<base>` when that remote branch exists, and with `<base>` otherwise.

#### Scenario: The base follows the lifecycle base and prefers the remote branch

- **WHEN** the base is worked out for a linked worktree of a repository whose primary checkout is on `main`: without `openspec/lifecycle.json` and without a remote; with a committed `openspec/lifecycle.json` of `{"base":"jk"}` and no `refs/remotes/origin/jk`; with that file and `refs/remotes/origin/jk`; and without that file while the primary checkout is on a detached HEAD
- **THEN** the results are, in order, `main`, `jk`, `origin/jk`, and no base
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-base.spec.ts --grep "the base follows the lifecycle base and prefers the remote branch"`
