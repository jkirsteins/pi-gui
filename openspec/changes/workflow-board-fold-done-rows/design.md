## Context

`WorkflowBoard` in `apps/desktop/src/features/workflows/workflow-board.tsx` groups subtasks into steps. `toggled` (a `Map<number, boolean>` keyed by step number) holds the user's step toggles, and `isExpanded` falls back to "open unless every node is merged". `shownTasks` lists the task IDs of open steps. It drops a hovered or focused task that is no longer shown, because an unmounted row gets no blur and no mouse leave. `WorkflowPane` renders the board with `key={workflow.id}`, so all board state belongs to one workflow.

## Goals / Non-Goals

Goals: fold merged rows in open steps that are not fully merged, so the rows that still matter show first.

Non-goals: collapsing the whole board when the workflow ends, collapsing steps that ended with failures, a side panel (TASK-244.3), any other board change.

## Decisions

### 1. Fold state

Add `const [unfolded, setUnfolded] = useState<ReadonlyMap<number, boolean>>(new Map())`, keyed by step number like `toggled`. A step is folded unless `unfolded.get(number)` is true. It lives in `WorkflowBoard`, so it belongs to one workflow thread, like the step toggles. Collapsing and opening a step keeps its fold state.

### 2. When the fold button shows

A step shows the fold button when it is open, `done > 0` and `done < step.length` (`done` counts `node.status === "merged"`, as the step header does). A step with one merged row also folds, so the rule has no special case. A fully merged step shows all its rows with no fold button when opened, as today.

### 3. Rendering

The fold button is the first `<li>` of `ul.workflow-board__rows`:

```
li
  button.workflow-board__done-fold [data-testid=workflow-done-fold] [aria-expanded] type=button
    "<done> done"
```

Its click calls `setUnfolded(new Map(unfolded).set(number, !isUnfolded))`. When folded, the row list skips nodes with `status === "merged"`. When unfolded, it renders every node in ordinal order, as today. The fold button is at the top because its place then does not move as rows merge. It is not a row, so it gets no `data-relation` and no status icon.

CSS in `apps/desktop/src/styles/workflows.css`: `.workflow-board__done-fold` uses the row's height, padding and font, a transparent background, the muted text color token the rows already use for status text, and the row's hover background. No new tokens.

### 4. Highlight

`shownTasks` lists only rows that are rendered: for an open step, every node when the step shows no fold button or is unfolded, else only the nodes that are not merged. The existing `activeTask` and `useEffect` then clear a hovered or focused row that folds away. Extract one helper `visibleNodes(step, number)` and use it both for `shownTasks` and for the row list, so the two cannot drift.

## Spikes

Spike in `/tmp/fold-spike`, run in the repository's Electron (`node_modules/electron`) with Playwright `_electron`:

1. Plain DOM: focus and hover button A, remove it. Electron fires `blur` and `focusout` on A itself, and `mouseenter` on button B, which slides under the pointer. Moving the pointer to the heading fires `mouseleave` on B.
2. React 19 (bundled with the repository's esbuild): the same steps. React gets no `onBlur` for A, because A is detached when the event fires and the event never reaches React's root listener. React gets `onMouseEnter` on B, then `onMouseLeave` on B after the move.

Result: without decision 4, `focusedTask` stays on the folded TASK-1.2 after the pointer moves away, the board keeps `data-highlighting`, and the new scenario fails. With decision 4 it passes. So the scenario proves the highlight fix.

The e2e fixture "Board steps" already shows that after TASK-1.2 merges, TASK-1.3's lead starts next (the test "highlight clears when its row's step collapses"). With concurrency 1, TASK-1.4 stays queued, so Step 2 then holds one merged row and one row that is not merged.

## Existing scenarios

- "Board statuses" uses the default fixture. There TASK-1.1 (Done) and TASK-1.2 (Running) share Step 1, so TASK-1.1 is now folded. The scenario drops its first check of TASK-1.1 "Done". The "Done" text stays covered by "Board steps", which opens the fully merged Step 1 and reads TASK-1.1 "Done".
- "Board steps" and "Highlight clears when its row's step collapses" open fully merged steps and expect their merged rows. They still pass. They do not count fold buttons, so the fold scenario itself opens the fully merged Step 1 and checks that no fold button shows (review fix round 1).
- No other test reads a merged row of a step that is not fully merged.

## Review bar

The scenario checks prove: when the fold button shows and when it does not, its text and `aria-expanded`, which rows a folded and an unfolded step show, and that a row that folds away leaves no highlight. They do not prove the look of the fold button (color, spacing, hover style). They do not prove that the fold state is kept per workflow thread or across step collapse; that follows from keeping it next to `toggled` in the same keyed component, which "Step toggles belong to one workflow" already covers for toggles. These are accepted risks.

## Risks / Trade-offs

- Fold state is keyed by step number, like step toggles. If a plan change renumbers steps, a fold state can move to another step. Step toggles already have this trade-off.
- Fold state resets when the user leaves the workflow thread, like step toggles.
