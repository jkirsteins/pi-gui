# Design

## Context

An epic workflow saves one record per workflow thread in `workflows.json`. Each subtask is a node with a status: waiting, running, merged or failed. The runner (`createWorkflowOwner` in `apps/desktop/electron/workflows/app-store-workflows.ts`) runs in passes ("ticks"). Each pass reads every running lead's `.pi/task/state.json`, saves results, then starts leads. Passes never overlap.

Before this change, a lead that ended with any outcome was saved as failed, a failed node never changed, and the workflow thread heard nothing. This change makes `completed` count as merged, recovers old failed records, tells the workflow thread about every ending without a merge, and gives the workflow thread a tool to change its plan after the user approves. The user decided against a retry: a failed subtask is either counted as done, dropped, or left failed.

## Assumptions tested

1. **A plain send waits for the whole run.** `deliverBackgroundInstruction` on an idle thread calls `driver.sendUserMessage`, which awaits pi's `session.prompt()`, which awaits the whole agent loop. Spike `/tmp/spike-deliver/spike.mjs`: a `PiSdkDriver` session with a fake model that answers after 1500 ms. `await driver.sendUserMessage(...)` resolved after 1541 ms, so at the run's end. On a running thread `deliverBackgroundInstruction` queues a follow-up and returns at once.
2. **`ask_user` blocks the run until the user answers.** The tool runs `await ctx.ui.select(...)` (`plugins/lifecycle/extensions/lifecycle.ts`). It is offered to every thread that is not a lifecycle worker (`mayAskUser` in `plugins/lifecycle/src/ask.ts`). With 1: awaiting a plain send in the runner would stop every workflow's passes until the user answers a question in the thread it woke.
3. **A queued message starts an idle thread, and queuing returns at once.** `replaceQueuedMessages` in the supervisor (`packages/pi-sdk-driver/src/session-supervisor.ts`) ends with `startQueuedMessageWhenIdle`, which starts the first queued message on an idle thread without awaiting the run. Spike `/tmp/spike-deliver/spike4.mjs`: an idle `PiSdkDriver` session with a model that answers after 1500 ms. `replaceQueuedMessages(ref, [m1])` resolved after 12 ms and the run started. A second call with `[m1, m2]`, as an out-of-date main copy would send it, resolved after 11 ms; the transcript ended `user:one, assistant, user:two, assistant`, with no repeat of m1 (the supervisor drops IDs it already started). The driver test "a message queued after pi settled, before the app heard, starts the next turn" (`packages/pi-sdk-driver/test/queue-after-settle.test.mts`) covers the same start.
4. **Two sends at once to one thread lose one.** Running thread: both build the queue from the same main copy, and `replaceQueuedMessages` keeps only the last list (reviewer repro). Idle thread: spike `/tmp/spike-deliver/spike2.mjs` and `spike3.mjs` sent two messages at once to an idle session; the second was refused with "Agent is already processing", also with `deliverAs: "followUp"`. One at a time is safe: `replaceQueuedMessages` resolves only after main's copy of the queue is updated (the runtime's event waits for main's `eventAck`, sent after `updateQueuedComposerMessages`).
5. **Node patches are safe outside a pass.** `DesktopAppStore.saveWorkflows` sets `this.workflowRecords` synchronously before it writes the file. A patch reads `host.workflows()` and calls `saveWorkflows` in one synchronous step.
6. **The lead's reason was not saved.** `set_stage` with an outcome kept the reason only in its reply. So the lifecycle must save it for the notice to quote it.
7. **The live record.** `~/Library/Application Support/pi/workflows.json` holds the TASK-281 workflow. TASK-274 is saved failed with a `lead.path`, and that lead's state is at done with outcome completed. 28 nodes wait on it. Decision 1 makes TASK-274 merged on the next pass.
8. **Confirm cards and the scripted e2e model.** `ctx.ui.confirm(title, message, { signal })` shows a question card, as `propose_epic_plan` does. The scripted model in `apps/desktop/tests/core/epic-workflow.spec.ts` answers other messages with "Noted.", so a notice starts a short run and ends.
9. **Values across the runtime bridge.** New bridge calls return `null` and `{ saved: ... }`, never `undefined`.

## Decisions

### 1. The result rule

`subtaskResult` in `apps/desktop/electron/workflows/workflow-scheduler.ts`:

```ts
export function subtaskResult(
  saved: WorkflowNodeStatus,
  lead: LeadTaskState | undefined,
): WorkflowNodeStatus {
  if (saved === "merged") return "merged";
  if (lead?.stage === "done") return lead.outcome === "closed" ? "failed" : "merged";
  return saved === "failed" ? "failed" : "running";
}
```

A saved merged result never changes. A saved failed one becomes merged when its lead is at done and not closed. This recovers TASK-274, and also a lead wrongly saved as "could not start" that later finishes. Only merged unblocks (`blockingDependencies`, `nextStarts` unchanged).

### 2. The runner tells the workflow thread, one message at a time

`refreshResults(id)` loops over `find(id)?.nodes` as it is at the start of the loop (the plain loop, as before this change). Per node:

- `running` with no `lead`: patch `{ status: "failed", error }` with the existing cut-off text, then `await tell(id, node.taskId, { kind: "not-started", reason: error })`.
- `running` or `failed` with a `lead`: `state = readState(node.lead.path)`, `status = subtaskResult(node.status, state)`. If unchanged, skip. Otherwise patch `{ status }`, plus `error: undefined` when merged. Then:
  - failed: `await tell(..., { kind: "closed", reason: state?.reason })`.
  - merged and `state?.outcome === "completed"`: `await tell(..., { kind: "completed", reason: state.reason })`.
  - merged with no outcome: no message.
- Every other node: skip.

The plain loop is safe: during a pass, nothing else changes the status of a running or failed node. `update_epic_plan` changes failed to merged (`satisfied`), removes waiting nodes (`drop`) and changes `waitsOn` (`edges`). The loop skips waiting nodes, and `subtaskResult("failed", closed)` gives failed again. `patch` merges into the node as saved now, so `waitsOn` from a plan change is kept.

`tell` is a local async function:

```ts
type Ending =
  | { readonly kind: "completed" | "closed"; readonly reason?: string }
  | { readonly kind: "not-started"; readonly reason: string };

async function tell(id: string, taskId: string, ending: Ending): Promise<void> {
  const workflow = find(id);
  const node = workflow?.nodes.find((entry) => entry.taskId === taskId);
  if (!workflow || !node) return;
  try {
    await host.deliver(
      { workspaceId: workflow.workspaceId, sessionId: workflow.sessionId },
      endingNotice(workflow, node, ending),
    );
  } catch (error) {
    console.error("[workflows] could not tell the workflow thread", error);
  }
}
```

Every call is awaited. Passes are serial, so the runner sends one message at a time to every thread (Assumption 4). `host.deliver` returns once the thread has the message (Decision 3), so no pass waits for a run (Assumption 2). A message is sent only after a saved change of status, so a later pass or a restart sends nothing again. If the app quits between the save and the send, or the workflow thread is archived, that message is lost; the board still shows the state.

### 3. `host.deliver` puts the message on the thread's queue

`deliverBackgroundInstruction` in `apps/desktop/electron/conversation/app-store-composer.ts` gets the option `alwaysQueue?: boolean` (in its function signature and in the `ConversationOwner` interface). Its queue branch runs when `session.status === "running" || options.alwaysQueue`. The branch is unchanged: it builds the list from main's queue copy plus the new follow-up, awaits `replaceQueuedMessages`, awaits `refreshState`, and returns.

`DesktopAppStore` wires the workflow host as `deliver: (ref, text) => this.conversationOwner.deliverBackgroundInstruction(ref, text, { alwaysQueue: true })`. `WorkflowOwnerHost.deliver`'s doc comment: `/** Puts a message on the thread's queue and resolves once it is queued; an idle thread starts it. Never waits for a run. */`.

The choice between queue and send is made in one place, after `ensureSessionReady`, and for this caller it is always "queue". So no status read can go stale, and no wait depends on a run starting (Assumption 3). There is no 10-second bound to hit.

### 4. The lead brief: wait until the lead has it, then save the lead

In `startLeads`, after `host.startLead(...)` returns `lead`:

```ts
const link = { lead: { ...lead.ref, path: lead.path } };
try {
  await host.deliver(lead.ref, briefText(workflow, node));
} catch (error) {
  const reason = `The lead thread started but could not get its task: ${error instanceof Error ? error.message : String(error)}`;
  await patch(id, node.taskId, { ...link, status: "failed", error: reason });
  await tell(id, node.taskId, { kind: "not-started", reason });
  continue;
}
await patch(id, node.taskId, link);
```

`briefText(workflow, node)` is the brief string as today, in a local function. The outer `try` keeps its `catch` for `baseOf`, `fetchBase`, `startLead` and the link patch; after its patch it does `await tell(..., { kind: "not-started", reason: message })`.

Why this order:

- The pass waits only until the brief is queued (Decision 3), so the next lead starts at once.
- The lead is saved only after its brief is queued. A restart before that leaves the node running with no lead, and the existing cut-off rule in `refreshResults` saves it failed and tells the workflow thread. The node never gets a second lead. No extra field or in-memory set is needed.
- A failed brief keeps the lead link. If the lead still ends at done and not closed (for example the user typed the task into it), Decision 1 makes the node merged.

### 5. The message text

`endingNotice(workflow, node, ending)`, a pure function in `app-store-workflows.ts`, joins with `\n`:

1. `Subtask ${node.taskId} (${node.title}) of the epic workflow for ${workflow.parentTask} ended without a merge: ${how}.`, with `how`: completed `its lead completed it with nothing to merge`; closed `its lead closed it`; not-started `its lead could not start`.
2. Only for a non-empty trimmed reason: `Reason: ${reason.trim()}`.
3. With `dependents` = waiting nodes whose `waitsOn` contains the task ID, joined by ", ", or `none`: completed `It counts as merged, so it no longer blocks: ${dependents}. No action is needed.`; otherwise `Waiting on it: ${dependents}. They stay blocked until you act.`
4. Only for closed and not-started: `Ask the user with ask_user what to do before you act. Then call update_epic_plan: satisfied counts it as done so the subtasks waiting on it may start, and drop and edges change the rest of the plan.`

### 6. The lifecycle saves the reason

`TaskState` in `plugins/lifecycle/src/state.ts` has `reason?: string`, read by `readState`. `set_stage` sets `next.reason = reason` with an outcome and deletes it otherwise.

### 7. The plan change is one pure function

In `apps/desktop/contracts/workflows.ts` (with `PlanEdge` and `hasCycle` moved there):

```ts
export interface PlanChange {
  /** Failed subtasks to count as done. */
  readonly satisfied: readonly string[];
  /** Waiting subtasks to remove. */
  readonly drop: readonly string[];
  /** The full new edges of the subtasks that have not started; undefined keeps the current ones. */
  readonly edges?: readonly PlanEdge[];
  /** Each subtask's status as the card showed it. */
  readonly seen: Readonly<Record<string, WorkflowNodeStatus>>;
}

export function changePlan<N extends WorkflowNodeView>(
  nodes: readonly N[],
  change: PlanChange,
): N[] | string;
```

`changePlan` ignores `seen`. It returns the first problem:

1. An ID in `satisfied`, `drop` or an edge is not a node: `${id} is not a subtask of this workflow.`
2. An ID is in both `satisfied` and `drop`: `${id} is named in both satisfied and drop.`
3. An ID in `satisfied` is not failed: `${id} is ${status}; only a failed subtask can be counted as done.`
4. An ID in `drop` is not waiting: `${id} is ${status}; only a waiting subtask can be dropped.`
5. An edge names a dropped ID: `The edge ${task} waits on ${waitsOn} names a dropped subtask.`
6. An edge's `task` is not waiting: `${task} has already started, so it cannot wait on another subtask.`

Result, in node order without dropped nodes: a `satisfied` node becomes merged without `error`, and keeps its lead. With `edges` given, every waiting node gets exactly the `waitsOn` of its edges; other nodes keep theirs. Dropped IDs leave every `waitsOn`. Then a cycle gives `The edges form a cycle, so nothing could start.` It reads only `status`, `waitsOn` and `error`, so it works on records saved before this change.

### 8. The tool `update_epic_plan`

In `apps/desktop/electron/workflows/workflow-runtime.ts`, registered next to `propose_epic_plan`:

- `description`: `Change the epic workflow this thread runs: count failed subtasks as done, drop waiting subtasks, or change the dependencies of subtasks that have not started. Use it after a subtask ended without a merge or when the user asks to change the plan. Always ask the user with ask_user first and do what they chose; never call it on your own. The user approves the change on one card. Merged and running subtasks keep their state.`
- Parameters, none required: `satisfied` (`Failed subtasks to count as done, so the subtasks waiting on them may start.`), `drop` (`Waiting subtasks to remove from the workflow. Subtasks waiting on them stop waiting on them.`), `edges` (same item schema as `propose_epic_plan`; `The full new list of dependencies of the subtasks that have not started. Leave it out to keep the current ones.`).
- `execute`: caller (else `This thread cannot change a workflow.`); `workflowOf` (null: `This thread runs no workflow. Use propose_epic_plan to start one.`); parse `satisfied` and `drop` with `parseIds`, and `edges` with `parseEdges`; `seen` from the workflow's nodes; `changePlan` (a string: `${reason} Nothing was changed.`); confirm card `Change the ${parentTask} workflow?` with `cardMessage(...)`, an empty line, `Count as done: ${ids}.` and `Drop: ${ids}.`; declined: `The user did not approve the change. Nothing was changed. If a reply from them follows as a message, act on it. Otherwise ask what to change.`; then `changeWorkflow`; not saved: `${reason} The workflow changed while the card was open. Nothing was changed. Look at the board and ask the user again.`; saved: `The user approved the change. pi-gui starts the subtasks that may start now. Tell the user and end your turn.`

`propose_epic_plan` checks `workflowOf(...) !== null`, and its "already runs a workflow" replies end with ` Use update_epic_plan to change it.`

### 9. The bridge and main

`WorkflowRuntimeBridge` has `workflowOf(caller, ctx): WorkflowView | null | Promise<...>` and `changeWorkflow(caller, change, ctx): Promise<PlanChangeResult>` instead of `hasWorkflow`, wired in `runtime-bridges.ts` and `main.ts`. `DesktopAppStore.workflowOf` returns the matching `this.state.workflows` entry or null. `DesktopAppStore.changeWorkflow` awaits `initialize()`, calls the owner, and ticks in the background on save.

The owner's `changeWorkflow(ref, change)` reads the workflow, refuses with `A subtask's status changed while the card was open.` when its task IDs differ from the keys of `seen` or any status differs from `seen`, runs `changePlan`, and saves. Read, checks and save have no `await` in between. So a change the user approved on an outdated card changes nothing, also for edges a full `edges` list removes by leaving them out.

### 10. The board

`nodeStatusLabel` (`apps/desktop/src/features/workflows/workflow-board.tsx`): for a waiting node, the blockers whose node is failed give `Blocked: ${ids} ended without a merge`; otherwise `Waiting on ...` or `Waiting`.

## Accepted risks

- **A queued message whose run fails to start** (for example a model sign-in error) stays in that thread's queue, and the thread shows the error. For a brief, the subtask stays running until its lead ends; the user sees the queued brief and the error in the lead thread. For a notice, the workflow thread shows it the same way.
- **A lost notice** when the app quits between saving a result and sending its message, or when the workflow thread is archived. The board still shows the state.

## Review fix round 1

Review of PR #69 at e1c7bf10, `.pi/task/review-log.md`. After the user dropped retry: (Round 2 below replaces `deliverWithoutWaiting` and its test with always queuing; where they differ, round 2 wins.)

| Finding                                                                       | Status                                                                                                            | Fix                                                                                                        | Proof                                                                                                                                                       |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. A retry is overwritten by an old copy of the node                          | No longer applies: there is no retry. Nothing else changes a running or failed node during a pass (Decision 2).   | None                                                                                                       | -                                                                                                                                                           |
| 2. A detached brief failure and a pass both fail a node and send two messages | No longer applies: the brief is awaited inside the serial pass (Decision 4). No code outside a pass fails a node. | Decision 4                                                                                                 | "a failed subtask wakes the workflow thread once" (TASK-1.5: one message)                                                                                   |
| 3. Two notices at once lose one                                               | Applies                                                                                                           | Every `tell` is awaited in the serial pass, and `host.deliver` is `deliverWithoutWaiting` (Decisions 2, 3) | "a failed subtask wakes the workflow thread once" (none sent before the previous one was taken), "a message to an idle thread returns once its run started" |
| 4. A restart before the lead has its brief strands the node running           | Applies                                                                                                           | The lead is saved only after it has its brief, so the existing cut-off rule handles a restart (Decision 4) | "a lead cut off before it has its first message fails after a restart"                                                                                      |
| 5. An outdated card still saves a full `edges` list                           | Applies                                                                                                           | `seen` (Decisions 7, 9), kept from 4f084477                                                                | "plan changes that are refused, declined or out of date change nothing"                                                                                     |
| 6. The completed test does not check that the notice names TASK-1.5           | Applies                                                                                                           | Kept from 03eea76f                                                                                         | "a completed subtask counts as merged, also in a record saved before"                                                                                       |
| 7. The approved-change test does not check unchanged nodes                    | Applies                                                                                                           | Assert TASK-1.4 and TASK-1.5 waiting and TASK-1.1, TASK-1.3, TASK-1.7 equal to their values before         | "an approved plan change is saved"                                                                                                                          |
| 8. The refusal test checks only IDs                                           | Applies                                                                                                           | Assert each reason text                                                                                    | "plan changes that are refused, declined or out of date change nothing"                                                                                     |
| NOTE: the main spec forbids a second lead                                     | No longer applies: without retry the main spec's sentence holds, so the requirement is not in the delta           | None                                                                                                       | -                                                                                                                                                           |

### Test details

- **"a failed subtask wakes the workflow thread once"** (`workflow-runner.spec.ts`): records as its scenario says, with `started(...)` for TASK-1.2 and `{ ...node("TASK-1.3", 2), status: "running" }`. Fake `startLead`: for TASK-1.4 (title starts with "TASK-1.4") throw `new Error("no worktree")`; for TASK-1.5 return `ref("lead-1.5")` and a `leadWith({ stage: "discuss" })` path. Fake `deliver`: to `lead-1.5` reject with `new Error("session closed")`; to `ref("wf")`, if a flag `taking` is set, record an overlap; set `taking`, push the text, wait 20 ms, clear `taking`, resolve; others resolve. Run, run, new runner over `structuredClone` of the records, run. Expect the statuses after the first run, TASK-1.5's lead defined, TASK-1.6 no lead, four messages, no overlap, and the words of the scenario.
- **"a lead cut off before it has its first message fails after a restart"** (`workflow-runner.spec.ts`): one waiting node TASK-1.2, `makeRepo()` project. First runner: `startLead` counts and returns `ref("lead-1")` with a `leadWith({ stage: "discuss" })` path; `deliver` to `lead-1` never resolves. Start its `tick()` without awaiting and poll until `deliver` was called for `lead-1`. Expect TASK-1.2 `running` with no lead. Second runner over `structuredClone` of the records, with a `startLead` that counts into the same counter and a `deliver` that records messages to `wf`: `await tick()`. Expect TASK-1.2 failed with the cut-off text, the counter at 1, and one message to `wf` that starts with "Subtask TASK-1.2 ". It fails on 03eea76f, where the lead is saved before its brief and the second runner sends the brief again.
- **"a message to an idle thread returns once its run started"** (new `apps/desktop/tests/unit/deliver-without-waiting.spec.ts`): call the exported `deliverWithoutWaiting` with a fake store cast to `OrchestrationOwnerHost`, implementing `sessionFromState`, `getSessionError` (undefined), `transcriptFor`, `subscribeToSessionEvents` (keeps the listener, returns an unsubscribe) and `deliverBackgroundInstruction`. Case 1: status starts `idle`; `deliverBackgroundInstruction` sets status `running`, makes `transcriptFor` return `[{ kind: "message", role: "user", text }]` (fill other fields with test values), calls the listener with a `sessionUpdated` event for that ref, and returns a promise that never resolves. Expect the delivery to resolve within 3 seconds. Case 2: `deliverBackgroundInstruction` rejects with `new Error("session closed")`; expect a rejection whose message contains "session closed".
- **"an approved plan change is saved"** and **"plan changes that are refused, ..."** (`workflow-plan.spec.ts`): as their scenarios say. Refusal replies, numbered from 0: 0 "no workflow"; 1 (`satisfied` TASK-1.4) "only a failed subtask can be counted as done"; 2 (`drop` TASK-1.7) "only a waiting subtask can be dropped"; 3 (edge from TASK-1.7) "has already started"; 4 "cycle". Replies 1 to 3 also contain their task ID. The declined case uses `{ satisfied: ["TASK-1.2"] }`. The outdated case runs `{ edges: [] }`; its fake `confirm` first expects `| TASK-1.4 | - |` and `| TASK-1.5 | - |` in the card, then sets TASK-1.5 running and returns true.

### Changes to the code already pushed (up to 03eea76f)

Retry comes from the first build (e33c6777) and from R1 (72df0a98). `briefPending`, `briefing`, `brief` and `briefFailed` come from R2/R3 (and Decision 2a of the first build). R6 was never committed. Line numbers are at 03eea76f.

Remove:

- `apps/desktop/contracts/workflows.ts`: `briefPending` in the saved lead type (line 22); `retry` in `PlanChange` (line 85) and every use in `changePlan` (lines 106, 111, 115, 128, and the `else if (change.retry...)` branch at line 139). Then rules 2, 3 and 6 read as in Decision 7: rule 2 checks `satisfied` against `drop` with the text `${id} is named in both satisfied and drop.`, rule 3 checks only `satisfied` with the text `... only a failed subtask can be counted as done.`, and rule 6 is `byId.get(edge.task)!.status === "waiting"`.
- `apps/desktop/electron/workflows/workflow-runtime.ts`: the `retry` parameter (line 218 to its end), the `parseIds(input.retry, ...)` lines (253-254), `retry` in the `PlanChange` literal (264), the `Start again:` card line (274), and "start failed subtasks again, " in the description (206).
- `apps/desktop/electron/workflows/app-store-workflows.ts`: the `notices` map (88) and its use in `tell` (113-120); `briefFailed` (125-141); `briefing` (143); `brief` (154-181); the re-read in `refreshResults` with its comment (186-188, back to `for (const node of find(id)?.nodes ?? [])`); the `briefPending` resend block at the end of the loop (210-215); `briefPending: true` in `startLeads` (249).
- `apps/desktop/tests/unit/workflow-runner.spec.ts`: the tests "a lead's brief does not hold up the next start", "a change saved during a pass is not overwritten" (uses retry, line 383), "messages to the workflow thread go one at a time" and "a lead cut off before its first message gets it after a restart" (uses `briefPending`, lines 450, 460).
- `apps/desktop/tests/unit/workflow-plan.spec.ts`: `retry` in "an approved plan change is saved" (240) with its TASK-1.3 assertions; the case `run({ retry: ["TASK-1.7"] })` (271) and its reply assertion; `valid` (290) becomes `{ satisfied: ["TASK-1.2"] }`. Renumber the reply assertions as in "Test details".

Simplify:

- `tell`: `async`, `try { await host.deliver(...) } catch { console.error(...) }`, awaited at every call (Decision 2).
- `startLeads`: after `startLead`, await the brief, then save the lead link; on a brief error save failed with the link and await `tell` (Decision 4). Keep `briefText`.
- `endingNotice` line 4 (line 80): drop ", retry starts it again with a new lead" (Decision 5).
- `apps/desktop/electron/orchestration/app-store-orchestration.ts` line 1361: replace "It rejects only when the send itself failed." with "It rejects when the send fails or the run does not start in time."
- `apps/desktop/tests/unit/workflow-runner.spec.ts`: rewrite "a failed subtask wakes the workflow thread once" and add "a lead cut off before it has its first message fails after a restart" (Test details). Add `apps/desktop/tests/unit/deliver-without-waiting.spec.ts`.

Keep as pushed: `seen` and its check (R4, 4f084477), `deliverWithoutWaiting` and its wiring in `app-store.ts` (R2), the R5 assertions that do not use retry, "a completed subtask counts as merged, also in a record saved before".

## Review fix round 2

Review of PR #69 at 67d3ea53, `.pi/task/review-log.md` under "## Fix round 1 at 67d3ea53". All three findings are accepted.

| Finding                                                                                                                                                                                                                       | Status                                                                                            | Fix                                                                                                                                                                                                                            | Proof                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. `deliverWithoutWaiting` reads the status before the composer decides how to send, so a thread that settles during readiness makes a pass wait for a whole turn, and one that starts makes a queued message count as failed | Accepted. Both repros in `/tmp/pi-pr69-review.K3h8CN/round1/delivery-races.cjs` fail at 67d3ea53. | Remove `deliverWithoutWaiting`. Always queue: Decision 3. The composer is the only place that decides, and for workflow messages it never sends a fresh prompt, so there is no turn to wait on and no run start to detect.     | "a workflow message is queued, also on an idle thread"; "leads start in their own worktrees and nest under the workflow" (the brief arrives as the lead's first user message through the real queue) |
| 2. The idle-delivery test cannot tell "resolved once the run started" from "resolved at once"                                                                                                                                 | Accepted. The guarantee it tests is gone with finding 1's fix.                                    | The new, simpler guarantee is "resolves once queued, never sends a fresh prompt". Its test fakes `sendUserMessage` as never resolving and checks it is never called, so a mutant that sends instead of queuing hangs or fails. | "a workflow message is queued, also on an idle thread"                                                                                                                                               |
| 3. "TASK-1.5 keeps its lead" is checked with `toBeDefined`                                                                                                                                                                    | Accepted.                                                                                         | Compare the saved lead with the ref and path the fake `startLead` returned. Test-only.                                                                                                                                         | "a failed subtask wakes the workflow thread once"                                                                                                                                                    |

### Changes to the code at 67d3ea53

Remove:

- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: `deliverWithoutWaiting` (the function at line 1363 with its doc comment), its line in the `OrchestrationOwner` interface (156) and its line in `createOrchestrationOwner` (211). `launchPromptDelivery` stays: `create_child_thread` and `send_message_to_thread` use it.
- `apps/desktop/tests/unit/deliver-without-waiting.spec.ts`: delete the file.

Change:

- `apps/desktop/electron/conversation/app-store-composer.ts`: add `readonly alwaysQueue?: boolean` to the options of `deliverBackgroundInstruction` (the `ConversationOwner` interface at line 207 and the function at line 819), and change the branch condition to `if (session.status === "running" || options.alwaysQueue)`.
- `apps/desktop/electron/application/app-store.ts` line 905: `deliver: (ref, text) => this.conversationOwner.deliverBackgroundInstruction(ref, text, { alwaysQueue: true })`.
- `apps/desktop/electron/workflows/app-store-workflows.ts`: the doc comment of `WorkflowOwnerHost.deliver` as in Decision 3.
- `apps/desktop/tests/unit/workflow-runner.spec.ts`, "a failed subtask wakes the workflow thread once": keep the path the fake `startLead` returns for TASK-1.5 in a variable `leadPath`, and replace `expect(nodes[3]!.lead).toBeDefined()` with `expect(nodes[3]!.lead).toEqual({ workspaceId: "ws", sessionId: "lead-1.5", path: leadPath })`.

Add:

- `apps/desktop/tests/unit/workflow-delivery.spec.ts`, test "a workflow message is queued, also on an idle thread". Build the conversation owner with `createConversationOwner`, with a fake store in the style of `apps/desktop/tests/unit/archived-thread-delivery.spec.ts`: `ensureSessionReady` resolves; `sessionFromState` returns `{ status: "idle", updatedAt: "t", title: "t" }`; `recordUserMessageRecency` and `refreshState` resolve; `getQueuedComposerMessages` returns `[]`; `driver.sendUserMessage` counts calls and returns a promise that never resolves; `driver.replaceQueuedMessages` records its list and resolves. Cast the fake to the host type. Case 1: `await owner.deliverBackgroundInstruction(ref, "Workflow notice", { alwaysQueue: true })` resolves (give the expect a 2-second timeout); the recorded list's last entry has text "Workflow notice" and mode "followUp"; the `sendUserMessage` count is 0. Case 2: a second owner whose `replaceQueuedMessages` rejects with `new Error("session closed")`; expect the delivery to reject with a message that contains "session closed". Before the fix, case 1 hangs on the never-resolving `sendUserMessage`.
