## Context

The board (`apps/desktop/src/features/workflows/workflow-board.tsx`) renders `WorkflowView.nodes` as one flat `<ul>` of buttons. The status text comes from `nodeStatusLabel`. `blockingDependencies` in `apps/desktop/contracts/workflows.ts` returns every unmerged dependency. The scheduler (`apps/desktop/electron/workflows/workflow-scheduler.ts`) starts a waiting subtask when `blockingDependencies` is empty, in ordinal order, up to `concurrency` minus the running count.

The user compared four mockups and chose the grouped steps list. Reference: `/tmp/workflow-order-poc/steps.html` and `/tmp/workflow-order-poc/shots/1-steps-*.png`.

## Goals / Non-Goals

Goals: show dependency order as steps, show progress, call out failed and needs-you subtasks, name only direct blockers, and show a subtask's upstream and downstream on hover or focus.

Non-goals: a graph view, a lanes or compact toggle, scheduler changes, `workflows.json` changes, sidebar changes.

## Decisions

### 1. Pure logic in `apps/desktop/contracts/workflow-order.ts`

A new browser-safe module next to `workflows.ts`. It imports only types and `blockingDependencies` from `./workflows`. It exports:

- `workflowSteps(nodes: readonly WorkflowNodeView[]): WorkflowNodeView[][]`. Depth 0: `waitsOn` is empty. Otherwise depth is 1 + the max depth of the nodes in `waitsOn`. Index `i` of the result is step `i + 1`. Inside a step, nodes are sorted by `ordinal`, then by `taskId` with `localeCompare(b, "en", { numeric: true })`, the same order as `nextStarts`.
- `directBlockers(node, nodes): string[]`. Take the unmerged dependencies (`blockingDependencies`). Drop each one that is a transitive dependency of another unmerged dependency of the same node. Keep `waitsOn` order.
- `isQueued(node, nodes): boolean`. True when `node.status === "waiting"` and `blockingDependencies` is empty. This is the scheduler's own start condition, so "Ready - queued" means "the scheduler will start it when a slot is free".
- `sharedBlockers(step, nodes): string[]`. The blocked nodes of a step are its waiting nodes with at least one direct blocker. When there are two or more, return the direct blockers that every one of them has, in the first blocked node's order. Otherwise return `[]`.
- `relatedTasks(taskId, nodes): { upstream: ReadonlySet<string>; downstream: ReadonlySet<string> }`. Upstream: every task reachable through `waitsOn`, merged or not. Downstream: every task that reaches `taskId` through `waitsOn`.

Why reduce the unmerged set, not `waitsOn` first: a dependency marked Done in Backlog.md at approval is merged even when its own dependencies are not. Reducing `waitsOn` first could then hide the real unmerged blocker and show "Ready - queued" for a task the scheduler will not start. Reducing the unmerged set gives the same result in every normal case (spike below) and never hides a blocker.

The plan tool refuses cycles and edges to unknown tasks, but the store does not check stored edges. So `workflowSteps` must not throw on an invalid stored graph. While it computes a node's depth it keeps a `visiting` set. A dependency that is unknown, or that is already being visited (it closes a cycle), adds nothing to the depth. The other functions already cope: `blockingDependencies` treats an unknown ID as unmerged, and `transitiveDependencies` stops at IDs it has seen. So such a row reads "Waiting on <ID>" and is never "Ready - queued". An invalid graph never looks runnable. The store stays as it is: the scheduler never starts these subtasks, and rejecting the file would disable every workflow. Spike: `/tmp/wfb-spike/safe.mjs` gives [[TASK-1, TASK-3], [TASK-2]] for the scenario's nodes and does not throw.

### 2. Row states and text

`nodeStatusLabel` is replaced by `nodeState(node, workflow, ui, hidden)` in `workflow-board.tsx`. It returns `{ kind, label }`. `hidden` is the step's shared blockers.

| kind        | when                                    | label                                                                                         |
| ----------- | --------------------------------------- | --------------------------------------------------------------------------------------------- |
| `done`      | status merged                           | Done                                                                                          |
| `failed`    | status failed                           | Failed                                                                                        |
| `needs-you` | running and the lead has an open dialog | Needs you                                                                                     |
| `running`   | other running                           | Running                                                                                       |
| `queued`    | `isQueued`                              | Ready - queued                                                                                |
| `waiting`   | other waiting                           | `Waiting on <direct blockers not in hidden>`, joined with ", ", or `Waiting` when none remain |

Each row is a button with `data-status="<kind>"`. It holds, in this order, an `aria-hidden` inline SVG icon (`data-testid="workflow-status-icon"`, `data-icon="<kind>"`, class `.workflow-board__icon`), the ID, the title and the status text (`data-testid="workflow-status"`, class `.workflow-board__status`). Icons: done is a filled check circle, running is a spinning arc, needs-you is a dot, failed is a cross, waiting is a hollow circle, queued is a dashed circle. The spinner stops under `prefers-reduced-motion: reduce`. Rows of kind `needs-you` and `failed` get a tinted background and a left border.

### 3. Step header hint: decided to include it

The header shows "after <IDs>" from `sharedBlockers`, and those IDs are left out of the row text. In the real TASK-281 data this turns 21 "Waiting on TASK-274" rows into one "after TASK-274" in the Step 2 header. A step with a single blocked row gets no hint, so that row keeps its full "Waiting on" text. Step 1 gets no hint.

### 4. Structure and collapse

```
section.workflow-board [data-testid=workflow-board] [data-highlighting]
  h2 "Workflow: <parent>"
  div [data-testid=workflow-summary]
  div [data-testid=workflow-attention]       (only when it has items)
  ol.workflow-board__steps
    li [data-testid=workflow-step] [data-step=N] [data-complete]
      span [data-testid=workflow-step-marker]   (number "N", or svg[data-icon=check] when complete)
      span [data-testid=workflow-step-line] [data-complete] [aria-hidden]   (every step but the last)
      button [data-testid=workflow-step-toggle] [aria-expanded]
        "Step N", hint, "K of M done",
        div[role=progressbar][aria-label="Step N progress"][aria-valuemin=0][aria-valuenow=K][aria-valuemax=M]
      ul (rendered only when expanded)
        li > button [data-testid=workflow-row] [data-task-id] [data-status] [data-relation]
             + p.workflow-board__error
  div [data-testid=workflow-designs]          (unchanged)
```

A step is complete when every node in it is merged. Collapse state: a `Map<number, boolean>` of user toggles in component state, keyed by step number. Without a toggle, a step is collapsed exactly when it is complete. `WorkflowPane` renders `WorkflowBoard` with `key={workflow.id}`, so toggles and the highlight belong to one workflow: switching to another workflow thread mounts a fresh board. Toggles reset when the user leaves the board, as before.

The step header (`.workflow-board__step-toggle`) has `min-height: 28px` and `padding-block: 4px`, not a fixed height. The hint has `flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere`, and the "K of M done" text has `flex: none; white-space: nowrap`. The header grows when the hint wraps, so no blocker ID is hidden and the header never overlaps the rows. The vertical line is a real element, `span[data-testid=workflow-step-line]`, not a pseudo-element, so tests can see it. Every step except the last has one. It is absolutely positioned from below the marker to the next step, has `data-complete` equal to the step's, and is tinted with `--success` when the step is complete.

### 5. Summary and banner

Summary text: "<merged> of <total> done", a `role="progressbar"` with `aria-valuenow` = merged and `aria-valuemax` = total, then "<n> needs you", "<n> running", "<n> failed", each only when not zero, then "<r> of <concurrency> slots in use". The progress bar has `aria-label="Workflow progress"` and `aria-valuemin="0"`. Its fill width is merged / total, where r counts nodes with status running (needs-you included, as the scheduler counts them).

Banner: one button per failed node, then one per needs-you node, each in ordinal order, with `data-testid="workflow-attention-item"` and `data-task-id`. Text: "<ID> failed - <title>" or "<ID> needs you - <title>". Clicking calls `onOpenLead` with the node's lead.

### 6. Related rows

Component state holds the hovered task ID and the focused task ID apart. `onMouseEnter` and `onMouseLeave` set and clear the hovered one; `onFocus` and `onBlur` set and clear the focused one. The active task is the hovered one, else the focused one. So a focused row stays highlighted after the pointer leaves another row. A hovered or focused ID counts only while its row is rendered. React fires no blur or mouse leave when a row unmounts, for example when its step completes and auto-collapses. So the board builds the set of task IDs in expanded steps, and the active task is the first of hovered and focused that is in that set. An effect with no dependency array also sets a stale ID back to null, so the highlight does not return when the user expands the step again. While an active task is set, the section gets `data-highlighting="true"` and every rendered row gets `data-relation`: `self`, `upstream`, `downstream` or `other`, from `relatedTasks`. Without it, rows have no `data-relation`. CSS dims `other` rows with `opacity: 0.4` (with at most a short opacity transition) and leaves `self`, `upstream` and `downstream` at opacity 1. The test reads the computed opacity with `expect.poll` over `getComputedStyle(row).opacity`, so a transition only delays the check. CSS tints `upstream` with `--accent` and `downstream` with `--merged`.

### 7. Colors

Only theme tokens from `apps/desktop/contracts/theme.ts`: `--success`, `--success-ink`, `--warning`, `--warning-ink`, `--error`, `--error-ink`, `--danger-tint-bg`, `--danger-tint-border`, `--accent`, `--accent-tint-bg-strong`, `--accent-tint-border`, `--merged`, `--muted`, `--muted-strong`, `--muted-subtle`, `--line-strong`, `--surface-muted`, `--overlay-hover`, `--focus-ring`, `--main`. Tints use `color-mix(in srgb, var(--x) N%, transparent)`. Glyphs on filled circles use `var(--main)`.

## Spikes

1. Order logic on the real data. `/tmp/wfb-spike/order.mjs` ran decisions 1 and 3 on `/tmp/workflow-order-poc/workflow.json` (30 nodes). Result: 6 steps. Step 1 is TASK-204.2 and TASK-274. Step 2 has 21 tasks with the header "after TASK-274", and every row reads "Waiting". Step 3 rows read "Waiting on TASK-275, TASK-279", "Waiting on TASK-255", "Waiting on TASK-251", "Waiting on TASK-255". TASK-204.9 (8 raw dependencies) reads "Waiting on TASK-204.1, TASK-204.5, TASK-204.6, TASK-204.7, TASK-204.8". This matches the mockup.
2. Plans may name Done subtasks. `workflow-runtime.ts` checks edges only against the subtask IDs, which include Done ones, and stores Done ones as `merged`. So the end-to-end fixture can make subtasks wait on the Done TASK-1.1.
3. Start order. `nextStarts` takes startable nodes by ordinal, up to `concurrency` minus running. With concurrency 1 and TASK-1.2 and TASK-1.4 both startable, TASK-1.2 starts and TASK-1.4 stays queued.
4. Needs you without a model. The existing "board statuses" test makes a row read "Needs you" with `emitTestSessionEvent` and a `hostUiRequest`. The new tests reuse it.
5. Theme tokens. All tokens in decision 7 exist in `deriveThemeTokens` in `apps/desktop/contracts/theme.ts`.
6. The existing "board statuses" test checks the TASK-1.1 row reads "Done". TASK-1.1 is alone in a complete Step 1, which now starts collapsed, so its row is not rendered. That check moves to the new "board steps" test, which expands the step first.

## End-to-end fixture

`setup()` in `apps/desktop/tests/core/epic-workflow.spec.ts` gets an option `steps: true`. It then writes subtasks TASK-1.1 "First" (Done), TASK-1.2 "Second", TASK-1.3 "Third", TASK-1.4 "Fourth", TASK-1.5 "Fifth", TASK-1.6 "Sixth", with ordinals in that order, and the plan uses concurrency 1 and these edges. The new tests start the workflow thread from New thread with `startThreadFromSurface` and the prompt "Run TASK-1 as a workflow", not through IPC (`apps/desktop/tests/AGENTS.md`). They return to the workflow thread by its `data-session-id` sidebar row, because the thread gets an auto title. Edges:

- TASK-1.2 waits on TASK-1.1
- TASK-1.4 waits on TASK-1.1
- TASK-1.3 waits on TASK-1.2
- TASK-1.6 waits on TASK-1.2
- TASK-1.5 waits on TASK-1.2 and TASK-1.3

Steps: 1 = TASK-1.1; 2 = TASK-1.2, TASK-1.4; 3 = TASK-1.3, TASK-1.6; 4 = TASK-1.5.

## Risks / Trade-offs

- Rows in a collapsed step are not in the DOM. Tests must expand a step before they check its rows.
- Hiding shared blockers from rows means a row may read only "Waiting". The step header next to it names the blockers.
