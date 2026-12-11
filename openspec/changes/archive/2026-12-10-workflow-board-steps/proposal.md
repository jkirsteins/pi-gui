## Why

The workflow board shows an epic's subtasks as flat text rows sorted by backlog ordinal. It does not show dependency order. In the real 30-task TASK-281 workflow, the root task TASK-274, which 28 others wait on, sits near the bottom of the list. "Waiting on TASK-274" repeats more than 20 times. The user cannot see at a glance what runs first, what runs next, and what needs them.

## What Changes

- The board groups subtasks into numbered steps ("Step 1", "Step 2", ...) by dependency depth. Rows inside a step keep ordinal order. A vertical stepper line joins the step markers. A step whose tasks are all merged shows a check in its marker and starts collapsed. The step header is a button with `aria-expanded`.
- Each step header shows "N of M done", a small progress bar, and "after <IDs>" when two or more waiting rows of the step share the same blockers.
- A summary at the top shows "X of N done" with a progress bar, the counts of needs-you, running and failed subtasks when they are not zero, and "R of C slots in use".
- Each row shows a status icon next to its status text. A waiting subtask whose dependencies are all merged now reads "Ready - queued" instead of "Waiting".
- "Waiting on" names only direct, unmerged blockers. A blocker is dropped when another unmerged blocker of the same subtask already depends on it, directly or transitively.
- A banner at the top lists every failed or needs-you subtask. Clicking an entry opens its lead, like a row.
- Hover or keyboard focus on a row marks its upstream and downstream subtasks and dims the rest. Hover and focus are tracked apart, so the focused row stays highlighted after the pointer leaves another row.
- Step toggles and the highlight belong to one workflow. Switching to another workflow thread shows that workflow's board in its default state.
- The step header grows when its "after <IDs>" hint wraps, so every blocker ID stays visible.
- A stored graph with an unknown dependency or a cycle does not crash the board. Such rows read "Waiting on <ID>" and are never "Ready - queued".
- The pure order logic lives in a new browser-safe module, `apps/desktop/contracts/workflow-order.ts`, with unit tests.

Kept as today: rows are buttons that open the lead (disabled without a lead), `node.error` is shown, the "Designs ready for approval" section is unchanged, the panel keeps its max height and scrolling, and the test ids `workflow-board`, `workflow-row` (with `data-task-id`) and `workflow-designs` stay.

Out of scope: a graph view, a lanes or compact toggle, any change to the workflow scheduler or the `workflows.json` format, and the sidebar.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: the board requirement changes (new statuses and direct blockers), and new requirements add steps, the summary and attention banner, and related-row highlighting.

## Impact

- `apps/desktop/contracts/workflow-order.ts` (new), `apps/desktop/src/features/workflows/workflow-board.tsx`, `apps/desktop/src/styles/workflows.css`.
- Tests: `apps/desktop/tests/unit/workflow-order.spec.ts` (new), `apps/desktop/tests/core/epic-workflow.spec.ts`. The new end-to-end tests start the workflow thread from New thread, not through IPC.
- `.pi/task/review-log.md`: records the review findings for this PR (the file is tracked on jk).
- No change to main process code, IPC, stored data or the scheduler.
