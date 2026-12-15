## Why

In an epic workflow thread, the workflow board sits above the transcript. It can take up to 45% of the window height (`.workflow-board` has `max-height: 45%`), so the transcript and the composer get squeezed. The user wants the board in the right side panel instead (TASK-244.3).

With the board out of sight when the panel is closed, the user also wants to see an epic's progress at a glance in the left sidebar, on the workflow thread's row, without opening the thread (TASK-352).

## What Changes

- The transcript of a workflow thread no longer shows the board above it. The transcript uses the full height of the main pane.
- The right side panel gets a "Workflow" tab in workflow threads. It shows the full board: every subtask with its status, the summary, and the "Designs ready for approval" section with its approve button. The tab is the first tab, it has no close button, and it is not offered in the "Add tab" chooser.
- The Workflow tab exists only in workflow threads. Other threads never show it.
- The side panel does not open by itself in a workflow thread. The first time the user opens it in a workflow thread with no saved layout, it shows the Workflow tab. After that the thread's saved selection wins.
- The board summary wraps by whole items, so it stays readable at side panel width.
- The sidebar row of a workflow thread shows a one-line progress subtitle under its title, for example "4 of 12 merged - 1 needs you - 3 running". It also names failed subtasks. It updates live, shortens with an ellipsis instead of wrapping, and gives the full text as a tooltip and as the row's accessible description.
- The board summary and the sidebar subtitle show the same counts for the same workflow, and they change together.

Out of scope: a summary on project folder rows, any "needs you" badge on the panel toggle or the tab, opening the panel automatically, the approval-action cleanup (TASK-265), and other task tabs (TASK-244.2).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: the board moves from above the transcript into a Workflow tab of the side panel, and the workflow thread's sidebar row shows the epic's progress.

## Impact

- `apps/desktop/contracts/workbench.ts`: a new tool reference `{ kind: "workflow" }` that saved layouts accept.
- `apps/desktop/src/features/workbench/workbench-state.ts`, `use-workbench.ts`, `workbench.tsx`: the Workflow tab is added in workflow threads only and cannot be closed.
- `apps/desktop/src/app/App.tsx`: the board renders in the side panel, not in the conversation.
- `apps/desktop/src/features/workflows/workflow-progress.ts` (new) and `workflow-board.tsx`: shared subtask counts and the subtitle text.
- `apps/desktop/src/features/threads/thread-groups.ts`, `sidebar.tsx`, `apps/desktop/src/styles/sidebar.css`, `apps/desktop/src/styles/workflows.css`: the subtitle and the board's panel layout.
- `apps/desktop/tests/core/epic-workflow.spec.ts`: two new tests, and the existing board tests open the Workflow tab first.
- Backlog: TASK-244.3 and TASK-352.
