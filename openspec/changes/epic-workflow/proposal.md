## Why

Today every task lead owns one task and one pull request. For an epic such as TASK-204 (11 subtasks with dependencies), the user tracks by hand what can start, what waits on which merge, and which lead needs them. The user wants to run an epic from one place (backlog task TASK-219, "Core" scope).

## What Changes

- A new pi-gui tool `propose_epic_plan`. A thread in a project calls it with a backlog parent task, the edges between its subtasks (each a "design dependency" or "order-only"), and a concurrency limit. The user approves the whole plan once, on one card. The thread then becomes the workflow thread of that epic.
- A runner in the app's main process (plain code, no model). It starts a normal task lead for each subtask whose design dependencies are merged on the base branch, up to the concurrency limit. Each lead runs in its own new worktree, branched from `origin/<base>`, and runs the normal lifecycle with unchanged gates. The runner starts dependents when their dependencies are merged. Its state is saved in `workflows.json`, so a run continues after an app restart.
- The workflow thread is visibly a workflow: its sidebar row has a "Workflow" badge, and its thread view shows a board. The board lists each subtask as Done, Running, Waiting on (which tasks), Failed or Needs you. Each lead nests under the workflow thread in the sidebar; its workers nest under the lead as today.
- Batched design approvals: the board lists every lead whose "Approve design" card is open, with its summary, and one button approves exactly those. Each approval still answers that lead's own card, so the lifecycle fingerprints the approved spec as today.
- Order-only edges: a subtask may be designed and approved before its order-only dependencies are merged. Only its build waits. The lifecycle keeps such a task in design with its approval recorded until the app tells it the dependencies are merged; the app then brings its worktree up to `origin/<base>`.

Out of scope: auto-merge, automatic spec approval, the project-wide chat (TASK-217), the cross-repo Chief (TASK-24), a wave barrier, re-planning a running workflow, stopping or editing a workflow, resuming leads that an app restart interrupted, and a lead that answers questions about the epic from the stored state. Merges are unchanged: each pull request keeps its merge card.

## Capabilities

### New Capabilities

- `epic-workflow`: plan approval, the runner, the workflow thread and board, batched design approvals, and the order-only build hold.

### Modified Capabilities

None.

## Impact

- New main-process code under `apps/desktop/electron/workflows/`, a new state slice `workflows` in `apps/desktop/contracts/desktop-state.ts`, and `parentTaskId` added to the parsed Backlog.md task list.
- Renderer: a workflow badge in `apps/desktop/src/features/threads/sidebar.tsx`, workflow links in `thread-groups.ts`, and a new board under `apps/desktop/src/features/workflows/`.
- Lifecycle plugin: `set_stage` into build reads `.pi/task/build-waits.json` and may skip a second card when the approved spec is unchanged (`plugins/lifecycle/extensions/lifecycle.ts`, `src/state.ts`, new `src/approval-title.ts`).
- Tests under `apps/desktop/tests/unit/`, `apps/desktop/tests/core/epic-workflow.spec.ts` and `plugins/lifecycle/test/`.
