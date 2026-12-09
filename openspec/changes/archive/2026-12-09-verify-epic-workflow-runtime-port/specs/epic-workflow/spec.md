## ADDED Requirements

### Requirement: A thread gets at most one workflow, also from parallel calls

When `propose_epic_plan` runs twice at once in one thread and the user confirms both cards, pi-gui SHALL save exactly one workflow for that thread. The other call SHALL reply that the thread already runs a workflow. This SHALL hold when the tool runs in a pi runtime process apart from Electron's main process.

#### Scenario: Two parallel plan calls in one thread save one workflow

- **WHEN** in the desktop app, in the project from "The plan card makes the thread a workflow thread", a scripted model answers "Run TASK-1 as a workflow" with one reply that holds two `propose_epic_plan` calls for TASK-1, so that two cards titled "Run TASK-1 as a workflow?" are open in that thread at the same time, and both cards are confirmed in one step
- **THEN** exactly one of the two tool results says "The user approved the plan" and the other says "already runs a workflow"
- **AND** the app state holds exactly one workflow, and exactly one sidebar row has a `.session-row__workflow` badge
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "two parallel plan calls in one thread save one workflow"`

### Requirement: A thread in a task worktree runs its project's epic

When `propose_epic_plan` runs in a thread whose workspace is a worktree of a project, pi-gui SHALL read the backlog of the project's primary checkout. The workflow's project SHALL be that primary checkout: each lead SHALL start in a new worktree of the project, next to the project's other worktrees, branched from the newest commit of the base branch on `origin`. The calling thread SHALL be the workflow thread.

#### Scenario: A task worktree thread runs its project's epic as a workflow

- **WHEN** in the project from "The plan card makes the thread a workflow thread", the primary checkout has an uncommitted change that renames TASK-1.2 to "Second in the primary checkout", the user starts a Worktree thread with the prompt "Run TASK-1 as a workflow", the scripted model calls `propose_epic_plan` with the plan from that scenario, and the user confirms the card
- **THEN** the new worktree's backlog still names TASK-1.2 "Second", and the card "Run TASK-1 as a workflow?" shows two table rows and lists "TASK-1.2: Second in the primary checkout" and "TASK-1.3: Third"; after the confirm the thread view shows the heading "Workflow: TASK-1"
- **AND** the app state holds exactly one workflow, and its thread is the Worktree thread
- **AND** TASK-1.2's lead runs in a new worktree whose root workspace is the project's primary checkout, whose folder sits in the same parent folder as the calling thread's worktree, and whose `HEAD` equals the newest commit on the origin's base branch
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a task worktree thread runs its project's epic as a workflow"`
