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

## Review fix round 1

Findings from the review of PR #69 at e1c7bf10, in `.pi/task/review-log.md`. Each one was checked against the code. Findings 1 to 5 were reproduced with `node --test /tmp/pi-pr69-review.K3h8CN/repros.cjs`: all five cases fail on e1c7bf10. All eight findings are accepted.

### Facts checked for this round

- **Main's queue copy is current when `replaceQueuedMessages` resolves.** The supervisor's `replaceQueuedMessages` awaits `emit(sessionUpdated)` before it returns (`packages/pi-sdk-driver/src/session-supervisor.ts`, `replaceQueuedMessages` and `emit`). Across the process boundary each event waits for main's `eventAck` (`runtime-host.ts`, `watchSession`), and main sends that ack only after its listener ran `updateQueuedComposerMessages` (`runtime-client.ts`, `enqueueEvent`). So a second queued message read after the first one resolved sees the first.
- **Two sends to one idle thread lose one.** Spike `/tmp/spike-deliver/spike2.mjs`: two `driver.sendUserMessage` calls at once on an idle `PiSdkDriver` session. The second is refused with "Agent is already processing", and the transcript holds only the first. `spike3.mjs` passes `deliverAs: "followUp"` to both, and the result is the same. So two notices sent at once to an idle workflow thread also lose one, not only on a running thread.
- **The codebase already has "send and return once the thread has it".** `send_message_to_thread` (`sendMessageToThreadToolResult` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`) awaits `deliverBackgroundInstruction` for a running thread, which returns once the message is queued. For an idle thread it uses `launchPromptDelivery`, which returns once the run has started (or answered) and does not wait for the run's end.

### R1. Results are decided on the subtask as saved now (findings 1 and 2)

Cause: `refreshResults` loops over `find(id)?.nodes`, a copy read before the loop. Each `await patch(...)` lets other code run: `changeWorkflow` (a retry) and `briefFailed`. The loop then decides later nodes from the old copy.

Fix in `apps/desktop/electron/workflows/app-store-workflows.ts`, `refreshResults`:

- Loop over the task IDs: `for (const taskId of (find(id)?.nodes ?? []).map((entry) => entry.taskId))`.
- At the start of each step read the node again: `const node = find(id)?.nodes.find((entry) => entry.taskId === taskId); if (!node) continue;`.
- Keep the rest of the step as it is. Between this read, `readState`, `subtaskResult` and the `patch(...)` call there is no `await`, and `patch` replaces the records synchronously (Assumption 3). So the check and the write are one step. A node that a retry made waiting is skipped. A node that `briefFailed` made failed gives `subtaskResult("failed", closed) === "failed"`, so nothing changes and no second message goes out.
- `briefFailed` already reads the node and calls `patch` with no `await` in between. Keep it.

Test: `apps/desktop/tests/unit/workflow-runner.spec.ts`, "a change saved during a pass is not overwritten".

- Use `makeRepo()`. Records: concurrency 3; TASK-1.2 `running` with lead `a = leadWith({ stage: "build" })`; TASK-1.3 `failed` with error "old" and lead `b = leadWith({ stage: "build" })`; TASK-1.4 `waiting`.
- Fake `startLead` returns `ref("lead-<n>")` and a new `leadWith({ stage: "discuss" })` path per call, counting from 1. Fake `deliver`: to `lead-1` it returns a promise the test rejects later; to other leads it resolves; to `ref("wf")` it records the text and resolves.
- First pass: `await owner.tick()`. Nothing changes for TASK-1.2 and TASK-1.3. TASK-1.4 starts with `lead-1`.
- Write `{ stage: "done", outcome: "closed" }` into `a`'s and `lead-1`'s state, and `{ stage: "done", outcome: "completed" }` into `b`'s state.
- Wrap `fake.host.saveWorkflows`: the first call after this point calls the original save (which sets the records at once), resolves a `held` promise, and then waits for a `release` promise. Later calls go straight through.
- Start the second pass without awaiting it. Await `held`: the pass now waits on saving TASK-1.2's result. Call `await owner.changeWorkflow(ref("wf"), { satisfied: [], retry: ["TASK-1.3"], drop: [], seen })`, where `seen` maps each saved node's task ID to its status at this moment; expect `{ saved: true }`. Reject `lead-1`'s brief with `new Error("runtime disconnected")` and poll until TASK-1.4 is `failed`. Resolve `release` and await the pass.
- Expect: TASK-1.3 `running` with lead session `lead-2`; TASK-1.4 `failed` with an error that contains "runtime disconnected"; of the messages to `wf`, exactly one starts with "Subtask TASK-1.4 " and it contains "could not start"; none starts with "Subtask TASK-1.3 ".
- Run `await owner.tick()` once more. Expect TASK-1.3 still `running` with lead session `lead-2`, and still no message that starts with "Subtask TASK-1.3 ". The old lead `b` is still at done with outcome completed, so this proves the old lead's result is not applied in a later pass either.
- Why it fails before the fix: the old copy makes TASK-1.3 merged (completed lead) and tells it, and writes TASK-1.4 failed a second time with a "closed" message.

### R2. Messages to one workflow thread go one at a time (finding 3)

Cause: `tell` sends every message at once. Two messages to a running thread both build the queue from the same main copy, and `replaceQueuedMessages` keeps only the last list. Two messages to an idle thread lose the second (spike above).

Fix, two parts:

1. **`host.deliver` returns once the thread has the message.** In `app-store-orchestration.ts` add:

   ```ts
   /**
    * Sends a message to a thread and returns once it is queued or its run started, not when the run ends.
    * It rejects only when the send itself failed.
    */
   export async function deliverWithoutWaiting(store: OrchestrationOwnerHost, sessionRef: SessionRef, text: string): Promise<void> {
     let sending: Promise<unknown> | undefined;
     const send = () => (sending = store.deliverBackgroundInstruction(sessionRef, text, { rollbackOnError: true, deliverAs: "followUp" }));
     if (store.sessionFromState(sessionRef)?.status === "running") {
       await send();
       return;
     }
     try {
       await launchPromptDelivery(store, sessionRef, text.trim(), "thread", send);
     } catch (error) {
       // The start check gave up (10 s timeout, a failed run), but the send may still go through.
       if (!sending) throw error;
       await sending;
     }
   }
   ```

   `launchPromptDelivery` rejects after 10 seconds without a start, or on a `runFailed` event, while the send goes on (its comment: "a late failure can never become an unhandled rejection"). A new lead worktree can take longer than 10 seconds to start its runtime. Without the fallback such a lead would be saved failed while it works on its task, and a retry would give the subtask two active leads (R6).

   Add `deliverWithoutWaiting(sessionRef: SessionRef, text: string): Promise<void>;` to the `OrchestrationOwner` interface and `deliverWithoutWaiting: (sessionRef, text) => deliverWithoutWaiting(store, sessionRef, text)` to `createOrchestrationOwner`. In `DesktopAppStore`'s `createWorkflowOwner({...})` wiring, set `deliver: (ref, text) => this.orchestrationOwner.deliverWithoutWaiting(ref, text)`. Change the doc comment of `WorkflowOwnerHost.deliver` to: `/** Sends a message and resolves once the thread has it, queued or with its run started; never waits for the run to end. */`. Do not change `send_message_to_thread`.

2. **The owner sends to one workflow thread one message at a time.** In `createWorkflowOwner` add `const notices = new Map<string, Promise<void>>();` keyed by `${workspaceId}:${sessionId}` of the workflow thread. `tell` builds the text at once, as today, then:

   ```ts
   const key = `${workflow.workspaceId}:${workflow.sessionId}`;
   const next = (notices.get(key) ?? Promise.resolve())
     .then(() => host.deliver(to, text))
     .then(
       () => undefined,
       (error: unknown) => console.error("[workflows] could not tell the workflow thread", error),
     );
   notices.set(key, next);
   ```

   `tell` stays synchronous and is never awaited, so no pass waits for it.

With part 1 each step of the chain ends when the thread has the message. The next step then reads a current queue (running thread) or finds the thread running and queues (idle thread).

Tests in `workflow-runner.spec.ts`:

- New: "messages to the workflow thread go one at a time". Records: TASK-1.2 and TASK-1.3 `running`, leads at `{ stage: "done", outcome: "closed" }`. Fake `deliver` to `wf` pushes `{ text, release }` to a list and returns a promise that resolves when `release()` is called. `await owner.tick()` must return. Expect one entry, about TASK-1.2. Call its `release()`, then poll for a second entry, about TASK-1.3. Release it. Wait a few event-loop turns and expect exactly two entries. Before the fix both entries are there right after the pass, so the "one entry" check fails.
- Change "a failed subtask wakes the workflow thread once": its fake delivery to `wf` now resolves at once, as the changed scenario says. With a delivery that never resolves, the chain would hold the second and third messages.

The real `deliverWithoutWaiting` is the path `send_message_to_thread` already uses and tests. No new Electron test.

### R3. A lead cut off before its first message gets it after a restart (finding 4)

Cause: `startLeads` saves the lead link, then sends the brief without waiting. A restart before the lead has the brief leaves the node running with a lead that never got its task. Nothing finds it.

Fix:

- `apps/desktop/contracts/workflows.ts`: add `readonly briefPending?: true;` to the `lead` type of `WorkflowNode` (the saved record), with the comment `/** Saved until the lead has its first message. */`. `workflowView` already strips the lead to its ref.
- In `createWorkflowOwner` add `const briefing = new Set<string>();` (lead session IDs whose brief this runner is sending now) and a function `brief(id: string, taskId: string): void`:
  - Read the workflow and node. Return unless the node is `running` and has a lead.
  - `const lead = node.lead; briefing.add(lead.sessionId);`
  - `host.deliver(lead, briefText(workflow, node))`. On success: read the node again; if it is still `running` with the same `lead.sessionId`, `patch(id, taskId, { lead: { workspaceId: lead.workspaceId, sessionId: lead.sessionId, path: lead.path } })` (this drops `briefPending`). On failure: `briefFailed(id, taskId, lead.sessionId, error)`. In both cases then `briefing.delete(lead.sessionId)`. Errors of the patch go to `console.error`.
  - `briefText(workflow, node)` is the brief string `startLeads` builds today, moved into a local function that uses `host.threadTitle(...)`.
- `startLeads`: save the lead as `{ ...lead.ref, path: lead.path, briefPending: true }`, then call `brief(id, node.taskId)` instead of the inline `host.deliver(...)`.
- `refreshResults`: after the result step for a node (R1), if the node, read again, is still `running`, has `lead.briefPending` and `!briefing.has(lead.sessionId)`, call `brief(id, taskId)`.
- A record saved before this change has no `briefPending`, so its running leads get no second brief.
- If the app quits after the lead has the brief but before `briefPending` is cleared, the lead gets the brief twice. It is the same text, so this is accepted.

Test: new "a lead cut off before its first message gets it after a restart" in `workflow-runner.spec.ts`. One waiting node TASK-1.2. First owner: fake `startLead` returns `ref("lead-1")` and a `leadWith({ stage: "discuss" })` path; `deliver` to `lead-1` counts and never resolves. Tick twice. Expect one brief, and the saved lead has `briefPending: true`. Second owner over `structuredClone` of the records, with `deliver` that counts and resolves. Tick, poll until the saved lead has no `briefPending`, tick again. Expect two briefs in total, TASK-1.2 `running` with session `lead-1`, and no message to `wf`. Before the fix the second owner sends no brief.

### R4. A plan change checks the statuses the card showed (finding 5)

Cause: `changeWorkflow` checks the change only against the rules. An `edges` list replaces the edges of every waiting subtask, including the ones it leaves out. If such a subtask starts while the card is open, the change still passes and saves a plan the user did not see.

Fix:

- `contracts/workflows.ts`: add to `PlanChange` the field `/** Each subtask's status as the card showed it. */ readonly seen: Readonly<Record<string, WorkflowNodeStatus>>;`. `changePlan` ignores it.
- `update_epic_plan` (`workflow-runtime.ts`): build `seen` from `workflow.nodes` (`Object.fromEntries(workflow.nodes.map((node) => [node.taskId, node.status]))`) and put it in `change`.
- `createWorkflowOwner().changeWorkflow`: before `changePlan`, refuse with `{ saved: false, reason: "A subtask's status changed while the card was open." }` when the workflow's task IDs differ from the keys of `seen`, or any node's status differs from `seen[taskId]`. Keep the read, this check, `changePlan` and the `saveWorkflows` call in one synchronous step.

Test: change the last case of "plan changes that are refused, declined or out of date change nothing" (`workflow-plan.spec.ts`) to the changed scenario: run `{ edges: [] }`, and in the fake `confirm` first expect the card message to contain `| TASK-1.4 | - |` and `| TASK-1.5 | - |`, then set TASK-1.5 to `running` and return true. Expect "Nothing was changed" and the saved records equal to `before` with TASK-1.5 running, so TASK-1.4 still waits on TASK-1.2. Before the fix TASK-1.4's edge is cleared. The declined case keeps `valid`.

### R5. Test gaps (findings 6, 7 and 8)

- **Finding 6**, "a completed subtask counts as merged, also in a record saved before": add `"TASK-1.5"` to the words the second message must contain.
- **Finding 7**, "an approved plan change is saved": take `const before = structuredClone(state.workflows[0]!.nodes)` before `run`. Expect `byId("TASK-1.4")` to match `{ status: "waiting", waitsOn: ["TASK-1.2"] }` and `byId("TASK-1.5")` to match `{ status: "waiting", waitsOn: ["TASK-1.3"] }`. Expect `byId("TASK-1.1")` and `byId("TASK-1.7")` to equal their entries in `before` with `toEqual`.
- **Finding 8**, the refusal test: besides the ID, expect the reason text of design Decision 5. With the case R6 adds, the replies are numbered from 0: reply 1 (`satisfied` TASK-1.4) contains "only a failed subtask can be counted as done or started again", reply 2 (`retry` TASK-1.7) the same, reply 3 (`retry` TASK-1.2, R6) "has not ended", reply 4 (`drop` TASK-1.7) "only a waiting subtask can be dropped", reply 5 (the edge from TASK-1.7) "has already started", reply 6 "cycle".

### R6. A subtask has at most one active lead (reviewer NOTE, with the user's wording)

The main spec's requirement "Each started subtask runs as a normal task lead" says a subtask never gets a second lead, and retry breaks that. The user's rule: a retry is fine, two leads at the same time are not.

Spec:

- The delta MODIFIES "Each started subtask runs as a normal task lead". Its "never a second lead" sentence is replaced with the user's wording, word for word: "A subtask SHALL have at most one active lead at any time, also across restarts. A new lead SHALL start only after the previous lead has ended and the user approved a retry with `update_epic_plan`; the runner SHALL never start a replacement lead on its own." The rest of its text is shortened to stay under OpenSpec's 500-character limit. Its sentence "The runner SHALL run at app start, after a plan approval and every 60 seconds" moves, unchanged, to the requirement "A result is decided on the subtask as it is saved now", which is about the runner's passes. Its two scenarios are copied unchanged.
- A new ADDED requirement "A retry waits until the old lead has ended" defines "ended" and holds the checks below.

**The gap that was found.** `changePlan` allows `retry` for any `failed` node. A node whose first message failed is saved `failed` but keeps its `lead`, and that lead thread can still be open. The user may even have typed the task into it by hand. A retry would then start a second lead while the first one can still work. So `failed` alone does not prove that the old lead has ended.

**Fix: `retry` checks that the old lead has ended.** A lead has ended when its task state is at done, or when its thread is archived or gone. A failed node with no lead (start error, or cut off before the lead existed) has no old lead, so it may be retried.

- `apps/desktop/contracts/workflows.ts`: `changePlan` gets a third parameter, `activeLeads: ReadonlySet<string>`, the task IDs whose lead has not ended. Split rule 3: for an ID in `satisfied` keep the failed check and its text. For an ID in `retry`, first the failed check with the same text, then: if `activeLeads.has(id)`, return `${id}'s lead has not ended. End its task (set_stage done) or archive its thread, then retry.` Add `export interface WorkflowForChange extends WorkflowView { readonly activeLeads: readonly string[] }`.
- `apps/desktop/electron/workflows/app-store-workflows.ts`: add to the returned owner `activeLeads(workflow: WorkflowRecord): string[]`. It returns the task IDs of nodes that have a `lead` where `!host.isArchived({ workspaceId: lead.workspaceId, sessionId: lead.sessionId })` and `readState(lead.path)?.stage !== "done"`. `host.isArchived` already returns true for a thread that is gone. `changeWorkflow` calls `changePlan(workflow.nodes, change, new Set(activeLeads(workflow)))` in the same synchronous step as the R4 `seen` check and the save. `readState` and `isArchived` are synchronous, so the step stays atomic.
- `WorkflowRuntimeBridge.workflowOf` (`workflow-runtime.ts`) returns `WorkflowForChange | null`. `DesktopAppStore.workflowOf` finds the record in `this.workflowRecords` and returns `{ ...workflowView(record), activeLeads: this.workflowOwner.activeLeads(record) }`, or null. `update_epic_plan` passes `new Set(workflow.activeLeads)` to its own `changePlan` call, so the refusal comes before any card. Main's check at confirm catches a lead that came back meanwhile.
- The refusal names a way out. The user can end the old lead's task or archive its thread, and then retry. `satisfied` and `drop` do not check `activeLeads`: they start no lead.

Why the rest of the code holds to the rule:

- **The runner never starts a replacement on its own.** `nextStarts` starts only `waiting` nodes, and only `retry` turns a node that had a lead back into `waiting`. After a restart, R3 resends the brief to the same lead and never starts a new one. Proven by "Dependents start after the merge, also after a restart" (TASK-1.2 has exactly one lead after a restart) and "a lead cut off before its first message gets it after a restart" (same lead).
- **A first message counts as failed only when the send failed.** With the fallback in R2, a lead that is slow to start is not saved as "could not start" while it works. The `activeLeads` check above already keeps such a lead from being retried. The fallback also keeps the workflow thread from getting a false message. Proven by "A first message counts as not sent only when its send failed".
- **The old lead's result is never applied to the retried subtask.** R1 reads the node again in each step, so a pass reads the lead that is saved now. Retry clears `lead`, and the new lead replaces it. `brief`'s success patch and `briefFailed` act only when the node's lead has the session they sent to. Proven by "a change saved during a pass is not overwritten", with its extra pass (R1).

Test for the retry check: in "plan changes that are refused, declined or out of date change nothing", add a case after "`retry` naming a running subtask": `await run({ retry: ["TASK-1.2"] })`. In `changeSetup`, TASK-1.2 is failed with lead `l2` at path `/tmp/l2`, which has no task state, and the fake host's `isArchived` returns false, so its lead has not ended. The fake bridge's `workflowOf` returns `{ ...workflowView(found), activeLeads: owner.activeLeads(found) }`, and `changeWorkflow` calls `owner.changeWorkflow`. Expect the reply to contain "TASK-1.2" and "has not ended". Before the fix the retry is accepted and a card is shown. The case "an approved plan change is saved" retries TASK-1.3, which has no lead, so it still passes. R1's test retries TASK-1.3 whose old lead `b` is at done, so it still passes.

Test for the new scenario: `apps/desktop/tests/unit/deliver-without-waiting.spec.ts`, test "a first message counts as not sent only when its send failed". It calls the exported `deliverWithoutWaiting` with a fake store cast to `OrchestrationOwnerHost`. The fake implements only what the function and `launchPromptDelivery` use: `sessionFromState` (status `idle`), `getSessionError` (undefined), `transcriptFor` (`[]`), `subscribeToSessionEvents` (keeps the listener, returns an unsubscribe), and `deliverBackgroundInstruction`.

- Case 1: `deliverBackgroundInstruction` returns a promise the test resolves later. Right after the call, the test sends the listener a `{ type: "runFailed", sessionRef, error: { message: "boom" } }` event (fill the other fields the type needs with test values). Then it waits a few event-loop turns and expects the delivery still pending. It resolves the send and expects the delivery to resolve. Before the fix the delivery rejects with "Failed to start thread: boom".
- Case 2: `deliverBackgroundInstruction` rejects with `new Error("session closed")`. Expect the delivery to reject with a message that contains "session closed".

The two e2e scenarios of the MODIFIED requirement are copied unchanged, and their tests exist in `apps/desktop/tests/core/epic-workflow.spec.ts`: `test("leads start in their own worktrees and nest under the workflow"` and `test("dependents start after the merge, also after a restart"`.
