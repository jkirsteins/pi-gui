# Design

## Context

An epic workflow is one record in `workflows.json`. Each subtask is a node with a status: waiting, running, merged or failed. The runner (`createWorkflowOwner` in `apps/desktop/electron/workflows/app-store-workflows.ts`) runs in passes. Passes go one at a time on a promise chain (`chain`). A pass reads each linked lead's `.pi/task/state.json`, saves results (`refreshResults`), archives finished leads, and starts leads (`startLeads`).

`update_epic_plan` (`apps/desktop/electron/workflows/workflow-runtime.ts`) changes a plan after the user confirms a card. The owner's `changeWorkflow` checks the change against the saved record (`seen`, `shown`) and saves it in one synchronous step. Today it runs outside the pass chain. That is safe only because no plan change touches a running or failed node in a way a pass could undo (archived design, Decision 2 of `2026-12-10-workflow-lead-handles-unmerged-subtasks`).

Retry breaks that. PR #69, review finding 1: `refreshResults` loops over the nodes it read at the start of the pass. If a retry saves a node as waiting during the pass, the pass later patches the old copy's result (failed or merged) onto it, and the retry is lost.

## Assumptions tested

1. **A lead and every thread below it can be stopped from main.** `pauseTreeOf(topology, ref)` in `apps/desktop/electron/thread-pause/pause-tree.ts` returns `ref` first, then its child threads (from `childLinks`) at every depth, and a workflow's leads. For a lead ref it returns the lead and its workers. `DesktopAppStore.stopThreadRunIfBusy(ref, { dropNotice: true })` (`apps/desktop/electron/application/app-store.ts`) drops a start waiting at the turn gate, forgets the notice owed to the parent, and calls `conversationOwner.cancelCurrentRun`, which aborts the run and closes the thread's open questions (`closeQuestionsForStop`). Stop on a top-level thread uses exactly these steps for every thread below it (`cancelCurrentRun` -> `stopTree` -> `stopBelow`). I ran the existing e2e test "stop on a workflow thread ends a lead that waits on a question" in this worktree; the result is recorded under "Spike results".
2. **The topology must still link the old lead when it is stopped.** `pauseTreeOf` finds the lead's workers through `childLinks`, which do not depend on the workflow record. But the lead is a sub-thread only while a node links it. So the stop runs before the retry's save removes the link. Then the stop is the same as the one a workflow Stop does.
3. **A fresh lead gets a new worktree and branch, never the old one.** `startLead` calls `startWorktreeThread`. `planWorktreeOptions` in `apps/desktop/electron/workspace/app-store-worktree.ts` names the folder `${slug}-${shortUniqueSuffix()}` and the branch `pi/${folderName}`. So two leads with the same title get different folders and branches. The old worktree and branch stay.
4. **Unlinking a lead makes it a plain top-level thread.** Every "is this a workflow lead" check reads the workflow records: `isWorkflowLead` (`workflowLeadOf` in `apps/desktop/contracts/workflow-cards.ts`), `subThreadKeys`, `pauseRootOf`, the card mirror and relay (`relayQuestions`, `mirrorLeadQuestions` loop over `node.lead`), and `refreshResults` / `archiveFinishedLeads` (read `node.lead.path`). Once no node names the old lead, none of them sees it. The lead's session still has the `pi-gui-workflow-lead` flag, which only the lifecycle plugin reads.
5. **The renderer can ask the user with a native confirm.** The sidebar archive icon uses `window.confirm` (`apps/desktop/src/features/threads/sidebar.tsx`), and `apps/desktop/tests/core/sidebar-archive-confirm.spec.ts` answers it with Playwright's `dialog` event. A tool card (`ctx.ui.confirm`) exists only inside a running tool in an extension runtime; main has no way to open one in the workflow thread without a new runtime call. So the board asks with `window.confirm`, and both paths share the card text (Decision 2) and the owner method (Decision 3).
6. **The scripted e2e model can keep a worker running.** In `apps/desktop/tests/core/epic-workflow.spec.ts` the scripted server answers a message that contains `HANG_WORKER` with `{ hang: true }`, and `runOrchestrationRuntimeTool` with `create_child_thread` starts a worker under a lead (test "finished leads are archived with their workers, closed ones are not"). The option `storeTool` makes TASK-1.2's lead wait on a "Which store?" question in `before_agent_start`, so the lead stays running.
7. **Plan changes and passes can share one chain without a deadlock.** A pass awaits only `host.deliver` (queues and returns, never waits for a run), git, `startLead` and saves. None of them waits on a tool of the workflow thread. So a tool call that waits for the chain cannot hold up the pass it waits for.

### Spike results

- Assumption 1: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "stop on a workflow thread ends a lead that waits on a question"`: passed (1 passed, 8.0 s) on 2026-12-26. So the stop steps end a lead whose run waits on a question.
- Assumptions 3 to 7 were checked by reading the named code.

## Decisions

### 1. The plan change gets `retry`

In `apps/desktop/contracts/workflows.ts`, `PlanChange` gets:

```ts
/** Failed or running subtasks to start again with a fresh lead. */
readonly retry?: readonly string[];
```

`changePlan` reads `const retry = change.retry ?? []` and adds these rules, in this order among the existing ones:

1. Rule 1 ("is not a subtask of this workflow") also checks every ID in `retry`.
2. After the `satisfied`/`drop` overlap rule: an ID in `retry` that is also in `satisfied` or `drop` gives `${id} is named in retry and in satisfied or drop.`
3. After the `drop` status rule: an ID in `retry` whose status is not failed or running gives `${id} is ${status}; only a failed or running subtask can be retried.`, and for status merged the text gets ` File a follow-up subtask instead.` at the end.
4. The edge rule ("has already started") is unchanged. A retried node is failed or running before the change, so no edge can name it as `task`.

Result: a node in `retry` becomes `{ ...rest, status: "waiting" }` where `rest` is the node without `lead`, `error` and `leadArchived`. Its `waitsOn` is kept. For that, the edge replacement tests the node's status before the change: `change.edges && (node.status === "waiting" || addedIds.has(node.taskId))`. This gives the same result as today for every other node, because `satisfied` turns failed into merged and both are "not waiting".

Shared card text, also in `contracts/workflows.ts`:

```ts
/** The retry lines both retry cards show. */
export function retryNote(
  nodes: readonly Pick<WorkflowNodeView, "taskId" | "status">[],
  ids: readonly string[],
): string[]
```

It returns `[]` for no IDs. Otherwise:

1. `Retry: ${ids.join(", ")}. Each gets a fresh lead once its dependencies are merged and a slot is free.`
2. Only when some IDs are running in `nodes`: `The running lead of ${runningIds.join(", ")} and its workers will be stopped first.`
3. `The old lead threads, worktrees, branches and pull requests are kept.`

### 2. The tool `update_epic_plan`

In `workflow-runtime.ts`:

- New parameter `retry`: `{ type: "array", items: { type: "string" }, description: "Failed or running subtasks to start again with a fresh lead. A running subtask's lead and its workers are stopped first. The old lead thread, worktree, branch and pull request are kept. A retried subtask keeps its dependencies." }`.
- `execute` parses it with `parseIds(input.retry, "retry")` next to `satisfied` and `drop`, and puts `retry` into `plan` only when it is not empty (`...(retry.length ? { retry } : {})`).
- The card message gets, after the `Add:` line, the lines of `retryNote(workflow.nodes, retry)`, or `Retry: -.` when `retry` is empty.
- The not-saved reply becomes `${result.reason} Nothing was changed. Look at the board and ask the user again.` The two stale reasons already say the change happened while the card was open, and a stop failure (Decision 3) is not a stale card.
- The description: after "count failed subtasks as done, " insert "retry failed or running subtasks with a fresh lead, ". Replace "Merged and running subtasks keep their state." with "Merged subtasks keep their state, and running ones do unless retried."

### 3. The owner runs every plan change between passes, and stops a running lead first

In `app-store-workflows.ts`, `WorkflowOwnerHost` gets:

```ts
/** Ends the runs of the lead and every thread below it, as Stop on a top-level thread does for the threads below it. Archives and deletes nothing. */
stopLeadTree(ref: SessionRef): Promise<void>;
```

The owner's `changeWorkflow(ref, change)` becomes:

```ts
changeWorkflow(ref: SessionRef, change: PlanChange): Promise<PlanChangeResult> {
  const step = chain.then(() => applyChange(ref, change));
  chain = step.then(
    () => undefined,
    (error: unknown) => console.error("[workflows] plan change failed", error),
  );
  return step;
}
```

`applyChange` is a local async function:

1. `checkChange(ref, change)`: the current body of `changeWorkflow` up to the save, as a synchronous function that returns `{ workflow, nodes, next }` or `{ saved: false, reason }`. Same checks and texts as today: no workflow, `seen`, `changePlan`, `nextMilestones`, `shown`.
2. If refused, return the refusal.
3. For each ID in `change.retry ?? []` whose node in `workflow` is running and has a `lead`: `await host.stopLeadTree(leadRef(node)!)`. If it throws, return `{ saved: false, reason: \`The lead of ${id} could not be stopped: ${message}.\` }`.
4. Run `checkChange` again; if refused, return the refusal. Then save in the same synchronous step: `host.workflows().map((entry) => (entry.id === checked.workflow.id ? { ...rest, nodes, ...next } : entry))`, where `rest` is the workflow without `milestones`, as today.

Why this closes the race:

- A plan change now waits for the pass that is running, and the next pass waits for the change. So no pass holds a copy of a node from before the change. `refreshResults` and `startLeads` need no change.
- If a pass changed a subtask while the card was open, the `seen` check refuses the retry. Example: the old lead reached done just before the retry ran; the pass saved the node merged; the retry is refused and the node stays merged.
- The second `checkChange` covers the awaits of step 3: a workflow archived or changed by another caller during the stop refuses the retry.

Why the order "stop, then save":

- The new lead can start only in a pass after the save. The stop is done before the save. So the old lead's run has ended before the new lead exists, and the old lead is still linked while it is stopped (Assumption 2).
- If the app quits between the stop and the save, the node stays running with the old, now idle, lead. Nothing starts a second lead. The user can retry again.
- If a stop fails, nothing is saved, and the old lead keeps the subtask.

`DesktopAppStore` wires the host method:

```ts
stopLeadTree: async (ref) => {
  await Promise.all(
    pauseTreeOf(this.pauseTopology(), ref).map((thread) =>
      this.stopThreadRunIfBusy(thread, { dropNotice: true }),
    ),
  );
},
```

`DesktopAppStore.changeWorkflow` is unchanged: it awaits the owner and ticks in the background after a save.

### 4. What happens to the old lead

- The retry removes `lead`, `error` and `leadArchived` from the node. `leadArchived` is only ever set on merged nodes, which cannot be retried; it is removed anyway, so the fresh lead is archived when it finishes.
- No code reads the old lead's task state again (Assumption 4). A later "done" of the old lead changes nothing.
- The old lead thread, its worktree, branch and any pull request are kept. It becomes a plain top-level thread in the sidebar, with its workers under it. Its own cards show in its own thread. Archiving the workflow thread later does not archive it.

### 5. The board

`apps/desktop/src/features/workflows/workflow-board.tsx`:

- `WorkflowBoard` gets the prop `onRetry: (node: WorkflowNodeView) => void`.
- In each row's `<li>`, after the row button and before the error line, for `node.status === "failed" || node.status === "running"`:

  ```tsx
  <button
    type="button"
    className="workflow-board__retry"
    data-testid="workflow-retry"
    data-task-id={node.taskId}
    onClick={() => onRetry(node)}
  >
    Retry
  </button>
  ```

  It is a sibling of the row button, because a button cannot hold a button.
- `WorkflowPane` passes:

  ```ts
  onRetry={(node) => {
    if (!api) return;
    const text = [`Retry ${node.taskId}?`, "", ...retryNote(workflow.nodes, [node.taskId])].join("\n");
    if (!window.confirm(text)) return;
    const seen = Object.fromEntries(workflow.nodes.map((entry) => [entry.taskId, entry.status]));
    void api
      .retryWorkflowSubtask(workflow.workspaceId, workflow.sessionId, node.taskId, seen)
      .then((result) => {
        if (!result.saved) window.alert(`${result.reason} Nothing was changed.`);
      })
      .catch(logUnexpectedActionError);
  }}
  ```

- `apps/desktop/src/styles/workflows.css`: `.workflow-board__retry` is a small text button under the row, indented like `.workflow-board__error`, using the theme's existing button colors.

### 6. The IPC call

- `apps/desktop/contracts/ipc.ts`: channel `retryWorkflowSubtask: "pi-gui:retry-workflow-subtask"`, and in `PiDesktopApi`: `retryWorkflowSubtask(workspaceId: string, sessionId: string, taskId: string, seen: Readonly<Record<string, WorkflowNodeStatus>>): Promise<PlanChangeResult>`.
- `apps/desktop/electron/preload.ts`: one `ipcRenderer.invoke` line, as for `respondToHostUiRequest`.
- `apps/desktop/electron/ipc/register-desktop-ipc.ts`: the handler checks that `taskId` is a string and `seen` is an object whose values are strings; otherwise it returns `{ saved: false, reason: "Invalid retry request." }`. Then it calls `store.retryWorkflowSubtask({ workspaceId, sessionId }, taskId, seen)`.
- `DesktopAppStore.retryWorkflowSubtask(ref, taskId, seen)`: awaits `initialize()`; finds the saved workflow of `ref` (else `{ saved: false, reason: "This thread runs no workflow." }`); builds `plan = { satisfied: [], drop: [], retry: [taskId], seen }`; runs `changePlan(workflow.nodes, plan)` and `nextMilestones(workflow.nodes, nodes, workflow.milestones, undefined)` as the tool does (a string is returned as the refusal reason); then returns `this.changeWorkflow(ref, { ...plan, shown: planShape(nodes, next.milestones) })`.

So both paths end in `owner.changeWorkflow` with the same checks.

### 7. Texts that name retry

- `endingNotice` line 4 becomes: `Ask the user with ask_user what to do before you act. Then call update_epic_plan: retry gives it a fresh lead, satisfied counts it as done so the subtasks waiting on it may start, and drop and edges change the rest of the plan.`
- The main spec sentence "A subtask SHALL never get a second lead, also across restarts." becomes "pi-gui SHALL never start a second lead for a subtask on its own, also across restarts; only a retry the user approved gives a subtask a fresh lead, after its old lead is stopped and unlinked."

## Review bar

The scenario checks prove:

- `changePlan` and the tool: which retries are accepted or refused, the saved node after a retry, the card and reply texts, and that a declined or stale card saves nothing.
- The runner: the stop comes before the save and before the new lead starts, the fresh lead starts by the normal rules, dependents start after it merges, the old lead's later state is ignored, a restart starts no extra lead, and a retry is never overwritten by a pass that read the node earlier.
- The real Electron surface: the Retry button shows only on failed and running rows, the native dialog shows the retry text, a dismissed dialog changes nothing, an accepted one stops the real old lead and its real worker, keeps the old thread and its worktree, moves the old lead out from under the workflow thread in the sidebar while the new lead nests under it, starts a fresh lead, and the row opens it.

They leave out (accepted risks):

- The look of the Retry button (position, size, colors) and the alert shown for a refused board retry.
- The phone app. It shows the board read-only and gets no retry.
- A real disk-full error. The tests fail a start with a thrown error instead.
- What the old lead does if the user later types into it. It still has the workflow-lead flag, so its lifecycle may act as a workflow lead (for example merge a safe pull request without a card).

## Accepted risks

- **The old lead's leftovers.** Its worktree and branch stay until the user removes them. This is what the user asked for.
- **A board retry waits for a pass.** A retry runs after the pass in progress. A pass can take up to the fetch timeout per start, so the board's dialog may take that long to show a result.
