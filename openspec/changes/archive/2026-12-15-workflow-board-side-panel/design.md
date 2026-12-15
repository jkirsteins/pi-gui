## Context

- The board is `WorkflowPane` in `apps/desktop/src/features/workflows/workflow-board.tsx`. `App.tsx` renders it inside `.conversation--thread`, above `ConversationTimeline`. `WorkflowPane` finds the workflow of the selected thread and renders nothing in other threads. `.workflow-board` in `apps/desktop/src/styles/workflows.css` has `max-height: 45%`.
- The right side panel is the workbench (`apps/desktop/src/features/workbench/`). Its tabs are the `tools` of a `TaskWorkbenchTemplate` (`apps/desktop/contracts/workbench.ts`). A tool is a `ToolRef`: a built-in kind (`files`, `changes`, `terminal`) or an extension view. The layout is saved per thread through `saveTaskWorkbenchTemplate`. `decodeTaskWorkbenchTemplate` checks it on both sides of IPC and on disk, and refuses unknown tool kinds. A thread without a saved layout gets `initialWorkbenchView`: hidden, one `changes` tab, `changes` selected.
- `useWorkbench` (`use-workbench.ts`) owns the live layouts of a window. `App.tsx` and `use-desktop-commands.ts` both read `workbench.view`. The tab shortcuts (`selectSidePanelTab`) index `workbench.view.tools`.
- `BUILTIN_TOOL_ENTRIES` feeds the "Add tab" chooser and the command palette's "Toggle ..." actions.
- The sidebar model is `buildThreadSidebarModel` in `apps/desktop/src/features/threads/thread-groups.ts`. It gets the whole `DesktopAppState` on every state push. It already marks workflow rows with `isWorkflow`. `sameEntry` keeps unchanged row objects, so rows rerender only when a compared field changes.
- The board's subtask state comes from `nodeState` in `workflow-board.tsx`: done, failed, needs-you (a running lead with an open card from `leadCardsForUser`), running, queued or waiting. The summary counts these kinds inside `WorkflowBoard`.

## Goals / Non-Goals

Goals: the board in a Workflow side panel tab in workflow threads only, a full-height transcript, and a live progress subtitle on the workflow thread's sidebar row.

Non-goals: project row summaries, a needs-you badge, opening the panel automatically, switching the tab of a thread that has a saved layout, the approval-action cleanup (TASK-265), other task tabs (TASK-244.2), any change to what the board shows.

## Decisions

### 1. The Workflow tab is its own tool reference, not a built-in tool

Add `| { readonly kind: "workflow" }` to `ToolRef` in `apps/desktop/contracts/workbench.ts`. Do not add it to `BUILTIN_TOOL_KINDS`. So the chooser, the command palette and the built-in panel table stay as they are, and nothing offers the tab outside workflow threads. `toolRefId({ kind: "workflow" })` is `"workflow"` (the existing non-extension branch). In `decodeTaskWorkbenchTemplate`, after the built-in field check, accept `tool.kind === "workflow"` as `{ kind: "workflow" }`. A saved selection of `workflow` then decodes, because it names a saved tool.

### 2. One derived view puts the tab first in workflow threads and removes it elsewhere

Add to `apps/desktop/src/features/workbench/workbench-state.ts`:

```ts
export const WORKFLOW_TOOL_ID = "workflow";
export function withWorkflowTab(
  view: TaskWorkbenchTemplate,
  workflowThread: boolean,
): TaskWorkbenchTemplate;
```

It removes every `workflow` tool from `view.tools`. With `workflowThread` true it returns the view with `tools: [{ kind: "workflow" }, ...others]` and the same selection. With false, when no tool was removed it returns `view` itself. Otherwise it returns `others`, and when the selection was `workflow` it selects the first other tool, or the chooser when none is left.

`useWorkbench` gets a new option `workflowThread: boolean`. It returns `view: effectiveWorkbenchView(entryView, { workflowThread, hasSavedLayout })` (decision 4) and `activeTool: activeWorkbenchTool(thatView)`. So the panel, the tab shortcuts and the close command all see the same tab list: Control+1 (Alt+1 elsewhere) selects the Workflow tab.

In `App.tsx`, compute `workflowThread` as "`snapshot.workflows` has a workflow whose `workspaceId` and `sessionId` equal `workbenchTarget`'s", and pass it to `useWorkbench`.

### 3. Selecting and closing the tab

In `reduceWorkbench`:

- `activate-tool` with `toolId === WORKFLOW_TOOL_ID` returns `reduceWorkbench(view, { type: "open-tool", tool: { kind: "workflow" } })`. The tab shown by the derived view may not be in the saved tools yet. This adds it, selects it, makes the panel visible, and saves the layout like any other tab.
- `close-tool` with `toolId === WORKFLOW_TOOL_ID` returns `view` unchanged.

In `Workbench` (`workbench.tsx`):

- `workbenchToolLabel` returns "Workflow" for `kind === "workflow"`. `ToolIcon` shows the existing `StatusIcon` from `apps/desktop/src/ui/icons.tsx`.
- The tab of `kind === "workflow"` renders no close button.
- `onTabKeyDown` ignores Delete and Backspace on the Workflow tab, so focus does not jump.

### 4. The first open lands on the Workflow tab; after that the saved selection wins

The user chose this after seeing the spike screenshots. The panel never opens by itself. A workflow thread with no saved layout opens the panel on the Workflow tab the first time. Once the thread has a saved layout, its saved selection wins. Plain threads do not change.

Add to `workbench-state.ts`:

```ts
export function effectiveWorkbenchView(
  view: TaskWorkbenchTemplate,
  options: { readonly workflowThread: boolean; readonly hasSavedLayout: boolean },
): TaskWorkbenchTemplate;
```

When `workflowThread` is true and `hasSavedLayout` is false, it returns `withWorkflowTab({ ...view, selection: { kind: "tool", toolId: WORKFLOW_TOOL_ID } }, true)`. Otherwise it returns `withWorkflowTab(view, workflowThread)`. Visibility never changes here.

In `useWorkbench`:

- Add `hasSavedLayout: boolean` to `WorkbenchEntry`, false in `ensureEntry`. Set it true when `getTaskWorkbenchTemplate` returns a template (not `null`), and in `persist` before the save is sent.
- Keep the latest `workflowThread` in the `current` ref, next to `api` and `target`.
- In `apply`, run the actions on `effectiveWorkbenchView(entry.view, ...)` instead of `entry.view`, and store the result. In `restore`, use `effectiveWorkbenchView(entry.initialView, ...)` as the fallback passed to `restoreWorkbenchView`. So the first explicit action, for example the toggle that opens the panel, starts from the Workflow selection and saves it.
- `toggleVisibility` reads the visibility from the same effective view.

Why this never switches a shown panel: a layout with no save is always hidden, because opening the panel is an action and every action saves. So the default only decides which tab the first open shows. A thread that becomes a workflow thread after its layout was saved keeps its saved selection.

### 5. The board renders in the panel

In `App.tsx`, remove `<WorkflowPane ... />` from `.conversation--thread`. Inside `<Workbench>`, render `<WorkflowPane snapshot={snapshot} api={api} runStateAction={runStateAction} onOpen={handleSelectSession} />` when `activeTool?.kind === "workflow"`, before the built-in branch. Narrow the built-in branch to `activeTool.kind !== "extension" && activeTool.kind !== "workflow"` so `renderBuiltinToolPanel` gets only built-in kinds. `WorkflowPane` itself does not change.

In `workflows.css`:

- `.workflow-board`: replace `flex: none; max-height: 45%; border-bottom: ...` with `height: 100%`. Keep `overflow-y: auto` and the padding.
- `.workflow-board__summary`: add `flex-wrap: wrap` and set `gap: 6px 14px`.
- Add `.workflow-board__summary > span { white-space: nowrap; }`.

### 6. One function counts subtasks for the board and the sidebar

Create `apps/desktop/src/features/workflows/workflow-progress.ts` (plain TypeScript, no React):

```ts
export type WorkflowNodeKind = "done" | "failed" | "needs-you" | "running" | "queued" | "waiting";
export function workflowNodeKind(
  node: WorkflowNodeView,
  workflow: WorkflowView,
  ui: UiBySession,
): WorkflowNodeKind;
export interface WorkflowCounts {
  readonly total: number;
  readonly merged: number;
  readonly needsYou: number;
  readonly failed: number;
  readonly running: number;
}
export function workflowCounts(workflow: WorkflowView, ui: UiBySession): WorkflowCounts;
export function workflowProgressText(counts: WorkflowCounts): string;
```

`UiBySession` is `Readonly<Record<string, SessionExtensionUiStateRecord>>`. `workflowNodeKind` holds the kind logic that is now at the top of `nodeState`: merged -> done, failed, running -> needs-you when `leadCardsForUser` returns a card else running, `isQueued` -> queued, else waiting. `nodeState` calls it and keeps only the labels. The `NodeKind` type in the board becomes `WorkflowNodeKind`. `WorkflowBoard` takes `merged`, `running`, `needsYou` and `failed` from `workflowCounts` instead of its own `count` helper. The attention banner keeps using the node kind.

`workflowProgressText` returns `"<merged> of <total> merged"`, then `" - <n> needs you"`, `" - <n> failed"` and `" - <n> running"`, each only when n is not zero.

Wording: "merged" follows the user's example and the backlog task. The order puts what needs the user first. An ellipsis cuts the end, so at narrow widths "needs you" stays visible longest. Waiting and queued subtasks show only through the total.

### 7. The sidebar row shows the subtitle on its own line

In `thread-groups.ts`:

- Add `readonly workflowProgress?: string` to `ThreadListEntry`.
- In `buildThreadSidebarModel`, build a map from `"<workspaceId>:<sessionId>"` to `workflowProgressText(workflowCounts(workflow, state.sessionExtensionUiBySession))` for each workflow. Set `workflowProgress` next to `isWorkflow`.
- Compare `workflowProgress` in `sameEntry`, so a changed text rerenders the row and an unchanged one does not.

In `sidebar.tsx`, render the subtitle as a direct child of the `.session-row` div, right after the `.session-row__select` button:

```tsx
<span
  id={`workflow-progress-${thread.session.id}`}
  className="session-row__workflow-progress"
  data-testid="workflow-progress"
  title={thread.workflowProgress}
>
  {thread.workflowProgress}
</span>
```

Give the select button `aria-describedby` with that id when `workflowProgress` is set. In `sidebar.css`:

```css
.session-row > .session-row__workflow-progress {
  grid-row: 2;
  grid-column: 2 / -1;
  margin-left: calc(
    var(--thread-disclosure-gap) + var(--thread-status-width) + var(--thread-status-gap)
  );
  min-width: 0;
  font-size: 11px;
  color: var(--muted-soft);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
```

The subtitle spans under the "Workflow" badge and the time, so it gets the full row width. A click on it selects the thread through the row's own click handler.

## Spikes

All spikes ran in a throwaway clone at `/tmp/wf-board-spike` (cloned from this worktree at `0836d477`, no remote, nothing pushed). The prototype followed decisions 1, 2, 3, 5 and 7, with rougher code. A spike e2e test, `tests/core/wf-spike.spec.ts` in the clone, reused the `setup()` of `epic-workflow.spec.ts` (scripted model, backlog fixture, a project extension that opens "Approve design: ..." in TASK-1.2's lead, `finishLead`, `tickWorkflows`). It ran the real Electron app with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background`.

Results:

1. Full-height transcript. With the board removed from the conversation and the panel closed, `.timeline-pane--thread` was 608 px high in a 632 px `.canvas--thread` (96%). The 90% bar in the scenario holds. Screenshot: `/tmp/wf-board-spike-shots/1-workflow-thread-panel-closed.png`.
2. The Workflow tab. In the workflow thread the tab strip read ["Workflow", "Review"]. The board, the attention banner, the steps, the rows ("Needs you", "Running", "Waiting on TASK-1.2") and "Approve 1 design" all render in the panel. Selecting the tab saved the layout with no save error, so the decoder change works on the main side too. Screenshot: `/tmp/wf-board-spike-shots/2-workflow-thread-panel-workflow-tab.png`.
3. Only in workflow threads. In a new Local thread the strip read ["Review"] and no `workbench-tab-workflow` existed. Screenshot: `/tmp/wf-board-spike-shots/3-plain-thread-panel-open-no-workflow-tab.png`.
4. Live subtitle. With "Plain thread" selected, finishing TASK-1.4's lead and running the runner changed the subtitle from "2 of 6 merged - 1 needs you - 1 running" to "3 of 6 merged - 1 needs you - 1 running" without opening the workflow thread.
5. Truncation and accessibility. At the default sidebar width (236 px) the subtitle had `scrollWidth` 208 and `clientWidth` 152, `text-overflow: ellipsis` and a height of 13 px (one line). Its `title` was the full text. `toHaveAccessibleDescription` on the select button passed with the full text. Screenshot: `/tmp/wf-board-spike-shots/4-sidebar-row-long-subtitle-cut.png`.
6. Existing unit tests. `workbench-state.spec.ts`, `workbench-persistence.spec.ts`, `thread-groups.spec.ts` and `workflow-order.spec.ts` all passed with the prototype (54 tests). `pnpm --filter @pi-gui/desktop run typecheck` passed.

What did not work at first, and the fixes now in the design:

- Subtitle inside the row body: the first try put the subtitle inside `.session-row__body`, next to the title. The "Workflow" badge and the time left it 17 to 53 px, so it read only "2 o..." or "2 of 6 m...". Placing it in the select button's grid with `grid-column: 2 / -1` did not help, because the badge columns there are implicit. Moving it to the row grid (decision 7) gave it 152 px: "2 of 6 merged - 1 needs yo...".
- Board summary at panel width: the summary is a flex row built for the main pane. In the panel each item wrapped word by word ("2 / of / 6 / done"). `flex-wrap: wrap` plus `white-space: nowrap` on the items (decision 5) fixed it. Each item was then 14 px high.
- The existing helper `approveWorkflow` in `epic-workflow.spec.ts` waits for `workflow-board` to be visible after the confirm. With the board out of the transcript it timed out. Every existing board test needs to open the Workflow tab first (see "Existing tests").
- Counting note: a subtask that was already Done before the run is a merged node, so it counts in both numbers ("2 of 6", not "2 of 5").

## Existing tests

`apps/desktop/tests/core/epic-workflow.spec.ts` is the only test file that reads the board. Add a helper `showBoard(window: Page)`: if `getByTestId("workbench")` is not visible, click `getByTestId("toggle-side-panel")`; click `getByTestId("workbench-tab-workflow")`; expect `getByTestId("workflow-board")` to be visible. It is safe to call twice. Call it wherever a test now expects the board after selecting or creating the workflow thread: in `approveWorkflow` (replace the `workflow-board` wait with a poll for one workflow in the app state, then `showBoard`), in `startWorkflowFromSurface`, after relaunches, and after the tests return to the workflow thread. The "held design approvals" test expects `workflow-board` count 0 in a lead thread; that still holds, because lead threads have no Workflow tab. The "board steps" test sets the board to 260 px with an inline style; that still works in the panel.

The two scenarios this change modifies only move "the thread view shows the heading" to the Workflow tab. Their commands stay the same.

## Review bar

The scenario checks prove: no board in the main pane and a transcript of at least 90% of the canvas height; the panel stays closed when a workflow thread is selected; the Workflow tab is first, has no close button, shows only in workflow threads and is not in the chooser; the board in the tab shows rows, statuses and the approve button; each summary item stays on one line; a saved Workflow tab decodes, is dropped outside workflow threads, cannot be closed, and is saved when selected; the first open of a workflow thread with no saved layout selects the Workflow tab, and later the saved selection wins within the window; the counts and the subtitle text; the subtitle on the workflow row only, its tooltip, its accessible description, its ellipsis at the default width, and its live update while another thread is selected; the board summary and the subtitle show the same merged, needs-you and running counts before and after a state change. The existing board scenarios, run in the panel, keep proving the board's behaviour, including the approve button.

They do not prove: the look of the tab and the subtitle (icon, color, spacing), the board's layout at panel widths other than the default and the 260 px check, the Control+1 shortcut on the Workflow tab, that the layout with the Workflow tab survives an app restart end to end (the unit test proves only the decoder), the `hasSavedLayout` bookkeeping in `useWorkbench` beyond the e2e path (open, switch tab, close, reopen), and agreement on the failed count (no scenario has a failed subtask in the e2e fixture; the unit test covers the failed count of the text). These are accepted risks.

## Risks / Trade-offs

- The spike did not prototype decision 4. The spike tab clicks showed that selecting the Workflow tab saves a layout, which is the path the default relies on.
- The board's step toggles and fold state live in the mounted board. Switching to another tab and back resets them, as switching threads already does.
- The board is now hidden while the panel is closed. Design approvals still reach the user as cards on the workflow thread, and the sidebar subtitle shows "needs you".

## Review fix round 1

The step-by-step tasks are in tasks.md, section "Review fix round 1". This section records the design changes.

- Finding 1 (accepted, rule 1): `useWorkbench` knew whether a thread is a workflow thread only for the current target. A restore that finished after a thread switch then fell back to the plain default and saved Review. New design: `useWorkbench` takes `workflowKeys: ReadonlySet<string>` (keys `"<workspaceId>:<sessionId>"` of every workflow thread) instead of `workflowThread: boolean`, and decides per thread. The current-target guard in `effectiveView` goes away.
- Finding 2 (accepted, rule 1): a saved layout may hold 32 tools. The derived Workflow tab made 33, and the decoder refused the save. New rule: the Workflow tab does not count toward `MAX_WORKBENCH_TOOLS`, in the decoder and in `actionLimitError`. A layout can hold at most one Workflow tab, because duplicate tools are already refused.
- Finding 3 (accepted, rule 3): test fix only. The summary checks compare each summary item's full text.
- Finding 4 (accepted, rule 3): the e2e scenario "The board shows in the Workflow tab, not above the transcript" now also checks the saved layout after each selection change. This is a contract change.

## Review fix round 2

The steps are in tasks.md, section "Review fix round 2".

- Finding (accepted, rule 1): round 1 stopped counting existing Workflow tabs, but `actionLimitError` still blocked adding the Workflow tab to a layout with 32 ordinary tools. A Workflow selection made while the saved layout restores is replayed onto the raw saved layout, which has no Workflow tab yet. The add was blocked silently, so the panel went back to hidden with Review saved. One rule now covers every path: the Workflow tab never counts toward `MAX_WORKBENCH_TOOLS`, and adding it is never limited. No shortcut special case.
