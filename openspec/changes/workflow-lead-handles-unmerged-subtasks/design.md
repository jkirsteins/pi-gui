# Design

## Context

An epic workflow saves one record per workflow thread in `workflows.json`. Each subtask is a node with a status: waiting, running, merged or failed. The runner (`createWorkflowOwner` in `apps/desktop/electron/workflows/app-store-workflows.ts`) runs in passes ("ticks"). Each pass reads every running lead's `.pi/task/state.json`, saves results, then starts leads. Ticks never overlap.

Today a lead that ends with any outcome is saved as failed, a failed node never changes, and the workflow thread hears nothing. This change makes `completed` count as merged, recovers old failed records, tells the workflow thread about every ending without a merge, and gives the workflow thread a tool to change its plan after the user approves.

## Assumptions tested

1. **`deliver` waits for the whole run of the thread it wakes.** `host.deliver` is `deliverBackgroundInstruction`. On an idle thread it calls `driver.sendUserMessage`, which awaits pi's `session.prompt()`. pi's `prompt()` awaits `_startRun`, which awaits the whole agent loop. Spike: a script in `/tmp/spike-deliver/` created a `PiSdkDriver` session with a fake model that answers after 1500 ms and timed `await driver.sendUserMessage(ref, { text: "hi" })`. Result: it resolved after 1541 ms, so at the run's end. The orchestration code works around the same fact with `launchPromptDelivery` ("without awaiting the turn"). On a running thread `deliverBackgroundInstruction` queues a follow-up and returns at once.
2. **`ask_user` blocks the run until the user answers.** `plugins/lifecycle/extensions/lifecycle.ts` runs `await ctx.ui.select(...)` in the tool. `ask_user` is offered to every thread that is not a lifecycle worker, so also to a workflow thread outside a task worktree (`mayAskUser` in `plugins/lifecycle/src/ask.ts`). Together with 1: if the runner awaited the notice, the workflow thread's run would wait on the user's answer, and no tick of any workflow would run meanwhile. So the runner sends notices without awaiting them.
3. **Node patches are safe outside a tick.** `DesktopAppStore.saveWorkflows` sets `this.workflowRecords` synchronously before it writes the file. A patch reads `host.workflows()` and calls `saveWorkflows` in one synchronous step, so two patches never lose each other's change.
4. **The lead's reason is not saved today.** `set_stage` with an outcome keeps the reason only in its reply (`endingReason` in `lifecycle.ts`). `state.json` has no reason. So the lifecycle must save it for the notice to quote it.
5. **The live record.** `~/Library/Application Support/pi/workflows.json` holds the TASK-281 workflow. TASK-274 is saved failed with a `lead.path`. That lead's `state.json` is `{"stage":"done","outcome":"completed",...}` with no reason. 28 nodes wait on TASK-274. Rule 1 below makes TASK-274 merged on the next tick, and the leads start up to concurrency 3.
6. **Confirm cards.** `ctx.ui.confirm(title, message, { signal })` in a tool shows a question card with markdown, as `propose_epic_plan` does today (proven by the e2e scenario "the plan card makes the thread a workflow thread"). `update_epic_plan` uses the same call.
7. **The e2e scripted model.** In `apps/desktop/tests/core/epic-workflow.spec.ts` the scripted model answers every other message with "Noted.". So the notice that "board statuses" now causes starts a short run in the workflow thread and ends. Nothing in that test needs to change for it.
8. **Values across the runtime bridge.** Results go through `port.postMessage`. To avoid relying on how `undefined` travels, the new bridge calls return `null` and an object `{ saved: ... }`, never `undefined`.

## Decisions

### 1. The result rule

Replace `subtaskResult` in `apps/desktop/electron/workflows/workflow-scheduler.ts` with:

```ts
export function subtaskResult(saved: WorkflowNodeStatus, lead: LeadTaskState | undefined): WorkflowNodeStatus {
  if (saved === "merged") return "merged";
  if (lead?.stage === "done") return lead.outcome === "closed" ? "failed" : "merged";
  return saved === "failed" ? "failed" : "running";
}
```

Update its doc comment: "A subtask's result: merged once its lead is done without closing it, failed when closed. A saved merged result never changes; a saved failed one becomes merged when its lead is done without closing." `blockingDependencies` and `nextStarts` do not change: only merged unblocks.

### 2. The runner reads failed nodes too and tells the workflow thread

In `createWorkflowOwner`:

- `refreshResults(id)` handles, per node:
  - `running` with no `lead`: patch `{ status: "failed", error }` with the existing error text, then `tell(id, node.taskId, { kind: "not-started", reason: error })`.
  - `running` or `failed` with a `lead`: `const state = readState(node.lead.path)`, `const status = subtaskResult(node.status, state)`. If `status === node.status`, skip. Otherwise patch `{ status }`, and when the new status is merged also `error: undefined`. Then:
    - new status failed: `tell(id, node.taskId, { kind: "closed", reason: state?.reason })`.
    - new status merged and `state?.outcome === "completed"`: `tell(id, node.taskId, { kind: "completed", reason: state?.reason })`.
    - merged with no outcome: no message.
  - Every other node: skip.
- The catch in `startLeads`: after its patch, `tell(id, node.taskId, { kind: "not-started", reason: <the error message it saved> })`.
- The archived-during-start path that patches back to waiting sends nothing.

`tell` is a local function:

```ts
type Ending =
  | { readonly kind: "completed" | "closed"; readonly reason?: string }
  | { readonly kind: "not-started"; readonly reason: string };

function tell(id: string, taskId: string, ending: Ending): void {
  const workflow = find(id);
  const node = workflow?.nodes.find((entry) => entry.taskId === taskId);
  if (!workflow || !node) return;
  host
    .deliver({ workspaceId: workflow.workspaceId, sessionId: workflow.sessionId }, endingNotice(workflow, node, ending))
    .catch((error: unknown) => console.error("[workflows] could not tell the workflow thread", error));
}
```

It is called after the patch's `await`, and it is never awaited (Assumption 1). A message is sent only on a saved change of status, and the status is saved before the message goes out. So a later tick or a restart sees no change and sends nothing again. If the app quits between the save and the send, or the workflow thread is archived, that message is lost; the board still shows the state. This is accepted.

### 2a. The lead brief is not awaited

Today `startLeads` awaits `host.deliver(lead.ref, brief)`. By Assumption 1 that waits for the new lead's whole first run. A lead in discuss usually asks the user with `ask_user`, so no further lead of any workflow started, and no tick ran, until the user answered. Replace the `await host.deliver(...)` with:

```ts
host.deliver(lead.ref, brief).catch((error: unknown) => briefFailed(id, node.taskId, lead.ref.sessionId, error));
```

`briefFailed` is a local async function. It finds the node. It does nothing unless the node still has status running and `node.lead?.sessionId === sessionId` (a retry or a result may have changed it meanwhile). Otherwise it patches `{ status: "failed", error: \`The lead thread started but could not get its task: ${message}\` }`, where `message` is the error's message or `String(error)`, and then calls `tell(id, taskId, { kind: "not-started", reason: <that error text> })`. Its own failures go to `console.error("[workflows] ...")`. The patch is safe outside a tick by Assumption 3.

The `try` around the start keeps its `catch` for errors from `baseOf`, `fetchBase`, `startLead` and the lead patch. A failed brief no longer reaches it.

### 3. The message text

`endingNotice(workflow, node, ending)` is a pure function in `app-store-workflows.ts`. It joins these lines with `\n`:

1. `Subtask ${node.taskId} (${node.title}) of the epic workflow for ${workflow.parentTask} ended without a merge: ${how}.` where `how` is:
   - completed: `its lead completed it with nothing to merge`
   - closed: `its lead closed it`
   - not-started: `its lead could not start`
2. Only when the reason is a non-empty string after trimming: `Reason: ${reason.trim()}`
3. With `dependents` = the IDs of the nodes with status waiting whose `waitsOn` contains `node.taskId`, joined with ", ", or `none`:
   - completed: `It counts as merged, so it no longer blocks: ${dependents}. No action is needed.`
   - closed and not-started: `Waiting on it: ${dependents}. They stay blocked until you act.`
4. Only for closed and not-started: `Ask the user with ask_user what to do before you act. Then call update_epic_plan: satisfied counts it as done so the subtasks waiting on it may start, retry starts it again with a new lead, and drop and edges change the rest of the plan.`

The message never starts with `!`, so `deliverBackgroundInstruction` does not refuse it as a shell command.

### 4. The lifecycle saves the reason

In `plugins/lifecycle/src/state.ts`, add to `TaskState`:

```ts
/** Why the task ended without a merged pull request; set together with outcome. */
reason?: string;
```

and in `readState` add `...(typeof raw.reason === "string" ? { reason: raw.reason } : {})`.

In `plugins/lifecycle/extensions/lifecycle.ts`, in `set_stage`: next to `next.outcome = input.outcome;` add `next.reason = reason;`. Next to `delete next.outcome;` add `delete next.reason;`.

### 5. The plan change is one pure function

Move `hasCycle` and the `PlanEdge` type from `workflow-runtime.ts` to `apps/desktop/contracts/workflows.ts` and export them. Add there:

```ts
export interface PlanEdge {
  readonly task: string;
  readonly waitsOn: string;
}

export interface PlanChange {
  /** Failed subtasks to count as done. */
  readonly satisfied: readonly string[];
  /** Failed subtasks to start again with a new lead. */
  readonly retry: readonly string[];
  /** Waiting subtasks to remove. */
  readonly drop: readonly string[];
  /** The full new edges of the subtasks that have not started; undefined keeps the current ones. */
  readonly edges?: readonly PlanEdge[];
}

/** The nodes after the change, or why the change is refused. */
export function changePlan<N extends WorkflowNodeView>(nodes: readonly N[], change: PlanChange): N[] | string;
```

`changePlan` checks in this order and returns the first problem as a string:

1. Every ID in `satisfied`, `retry`, `drop`, and both IDs of every edge, is a node: else `${id} is not a subtask of this workflow.`
2. No ID is in more than one of the three lists: else `${id} is named in more than one of satisfied, retry and drop.`
3. Every ID in `satisfied` and `retry` has status failed: else `${id} is ${status}; only a failed subtask can be counted as done or started again.`
4. Every ID in `drop` has status waiting: else `${id} is ${status}; only a waiting subtask can be dropped.`
5. No edge names a dropped ID: else `The edge ${task} waits on ${waitsOn} names a dropped subtask.`
6. Every edge's `task` is a node whose status after the change is waiting (status waiting and not dropped, or in `retry`): else `${task} has already started, so it cannot wait on another subtask.`

Then it builds the result, keeping the node order and dropping the dropped nodes:

- In `satisfied`: the node without `error`, with status merged. The `lead` stays.
- In `retry`: the node without `lead` and without `error`, with status waiting.
- Others: unchanged.
- `waitsOn`: when `edges` is given, every node whose new status is waiting gets the `waitsOn` IDs of the edges whose `task` is that node, in edge order. Every other node keeps its `waitsOn`. In both cases, dropped IDs are removed from every `waitsOn`. When `edges` is undefined, every node keeps its `waitsOn` minus dropped IDs.
- 7. If `hasCycle` over the new nodes' IDs and their `waitsOn` finds a cycle, return `The edges form a cycle, so nothing could start.`

It works on any saved record, also one saved before this change, because it reads only `status`, `waitsOn`, `lead` and `error`.

### 6. The tool `update_epic_plan`

In `apps/desktop/electron/workflows/workflow-runtime.ts` add `export const updateEpicPlanToolName = "update_epic_plan"` and `createUpdateEpicPlanTool(deps: WorkflowToolDeps)`. `createWorkflowRuntimeExtension` registers both tools.

- `label`: `Update epic plan`.
- `description`: `Change the epic workflow this thread runs: count failed subtasks as done, start failed subtasks again, drop waiting subtasks, or change the dependencies of subtasks that have not started. Use it after a subtask ended without a merge or when the user asks to change the plan. Always ask the user with ask_user first and do what they chose; never call it on your own. The user approves the change on one card. Merged and running subtasks keep their state.`
- `promptSnippet`: `update_epic_plan: change this thread's epic workflow after the user decided how.`
- `parameters` (none required):
  - `satisfied`: array of strings, `Failed subtasks to count as done, so the subtasks waiting on them may start.`
  - `retry`: array of strings, `Failed subtasks to start again with a new lead.`
  - `drop`: array of strings, `Waiting subtasks to remove from the workflow. Subtasks waiting on them stop waiting on them.`
  - `edges`: the same item schema as in `propose_epic_plan`, `The full new list of dependencies of the subtasks that have not started. Leave it out to keep the current ones.`

`execute`, in order:

1. `caller = deps.callerOf(ctx)`; none: reply `This thread cannot change a workflow.`
2. `workflow = await deps.workflowOf(caller, ctx)`; null: reply `This thread runs no workflow. Use propose_epic_plan to start one.`
3. Parse `satisfied`, `retry` and `drop` with a helper `parseIds(value, name)`: undefined gives `[]`; a list of strings gives the trimmed strings; anything else gives the reply `${name} must be a list of subtask IDs. Nothing was changed.` Parse `edges` with the existing `parseEdges` when it is given, and keep it undefined when it is not; a parse error replies `${error} Nothing was changed.`
4. `nodes = changePlan(workflow.nodes, change)`; a string: reply `${nodes} Nothing was changed.`
5. `approved = await ctx.ui.confirm(\`Change the ${workflow.parentTask} workflow?\`, message, { signal })` where `message` is `cardMessage(workflow.concurrency, nodes)` followed by an empty line and the three lines `Count as done: ${ids}.`, `Start again: ${ids}.`, `Drop: ${ids}.`, each with the IDs joined by ", " or `-`.
6. Not approved: reply `The user did not approve the change. Nothing was changed. If a reply from them follows as a message, act on it. Otherwise ask what to change.`
7. `result = await deps.changeWorkflow(caller, change, ctx)`. `result.saved === false`: reply `${result.reason} The workflow changed while the card was open. Nothing was changed. Look at the board and ask the user again.`
8. Saved: reply `The user approved the change. pi-gui starts the subtasks that may start now. Tell the user and end your turn.`

In `propose_epic_plan`, both "already runs a workflow" replies get the sentence ` Use update_epic_plan to change it.` appended, and its check uses `(await deps.workflowOf(caller, ctx)) !== null` instead of `hasWorkflow`.

### 7. The bridge

`WorkflowRuntimeBridge` in `workflow-runtime.ts`:

- Remove `hasWorkflow`.
- Add `readonly workflowOf: (caller: SessionRef, ctx: ExtensionContext) => WorkflowView | null | Promise<WorkflowView | null>;`
- Add `readonly changeWorkflow: (caller: SessionRef, change: PlanChange, ctx: ExtensionContext) => Promise<PlanChangeResult>;` with `export type PlanChangeResult = { readonly saved: true } | { readonly saved: false; readonly reason: string };` in `contracts/workflows.ts`.

`apps/desktop/electron/runtime/runtime-bridges.ts`: `createRuntimeWorkflowBridge` calls `workflows.workflowOf` and `workflows.change`; `createWorkflowHostHandlers` answers them with `bridge.workflowOf(...resolve(caller))` and `bridge.changeWorkflow(ref, change as PlanChange, ctx)`. Remove `workflows.hasWorkflow`.

`apps/desktop/electron/main.ts`: `workflowOf: (caller) => store.workflowOf(caller)` and `changeWorkflow: (caller, change) => store.changeWorkflow(caller, change)`; remove `hasWorkflow`.

### 8. Main applies the change

In `createWorkflowOwner` add:

```ts
/** Checks and saves the change in one synchronous step, against the workflow as it is now. */
changeWorkflow(ref: SessionRef, change: PlanChange): Promise<PlanChangeResult>
```

It finds the workflow of `ref`; none gives `{ saved: false, reason: "This thread runs no workflow." }`. It runs `changePlan(workflow.nodes, change)`; a string gives `{ saved: false, reason }`. Otherwise it calls `host.saveWorkflows` with that workflow's `nodes` replaced, with no `await` between the read and the call, and resolves `{ saved: true }`.

This re-check is what makes a confirm on an outdated card safe: a node that started, or a failed node that was retried meanwhile, fails rules 3, 4 or 6. A tick cannot slip in between: `startLeads` marks a node running in the same synchronous step in which it reads it.

In `DesktopAppStore` (`apps/desktop/electron/application/app-store.ts`):

- Replace `hasWorkflow(ref)` with `workflowOf(ref): WorkflowView | null`, which returns the entry of `this.state.workflows` with the same `workspaceId` and `sessionId`, or null.
- Add `async changeWorkflow(ref, change): Promise<PlanChangeResult>`: `await this.initialize()`, call the owner, and on `saved` call `this.tickWorkflowsInBackground()`.

### 9. The board

In `nodeStatusLabel` (`apps/desktop/src/features/workflows/workflow-board.tsx`), for a waiting node: take `blockers = blockingDependencies(...)`. Let `ended` be the blockers whose node has status failed. If `ended` is not empty, return `Blocked: ${ended.join(", ")} ended without a merge`. Otherwise keep `Waiting on ...` or `Waiting`.

## Open points

- **A retried subtask's old lead leaves the workflow group in the sidebar.** The sidebar nests threads under the workflow thread through each node's `lead`. Retry clears the `lead`, so the old lead thread shows at the top level. Accepted.
