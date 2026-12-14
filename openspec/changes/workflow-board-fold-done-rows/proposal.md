## Why

On the epic workflow board, a step collapses only when every subtask in it is merged. In the real TASK-281 workflow (40 subtasks), Step 1 reads "33 of 36 done" with 3 running. Step 1 stays open and shows 33 Done rows before the 3 running rows, so the rows that still matter are below the fold.

## What Changes

- In an open step that is not fully merged, the merged rows fold into one button at the top of the step's rows, for example "33 done". It starts folded. Clicking it shows the merged rows in their usual ordinal places. Clicking again folds them.
- Rows that are not merged (running, needs you, failed, queued, waiting) stay visible.
- A step with no merged rows shows no fold button. A fully merged step keeps today's behaviour: a check in its marker, starts collapsed, and shows all its rows when the user opens it, with no fold button.
- A hovered or focused row that folds away leaves no highlight behind.
- The "Board statuses" scenario no longer expects the merged TASK-1.1 row to be shown at first, because it shares Step 1 with the running TASK-1.2 and is now folded.

Out of scope: collapsing the whole board when the workflow finishes, collapsing steps that ended with failures, moving the board to a side panel (TASK-244.3), and any other board change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: open steps that are not fully merged fold their merged rows into one button.

## Impact

- `apps/desktop/src/features/workflows/workflow-board.tsx`: fold state and the fold button.
- `apps/desktop/src/styles/workflows.css`: style for the fold button.
- `apps/desktop/tests/core/epic-workflow.spec.ts`: one new test, and the "board statuses" test drops its TASK-1.1 check.
