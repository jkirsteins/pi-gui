## Context

`propose_epic_plan` lives in `apps/desktop/electron/workflows/workflow-runtime.ts`. It knows nothing about the lifecycle. The lifecycle plugin (`plugins/lifecycle/extensions/lifecycle.ts`) runs in the same pi session as an extension. It owns the task state, the understanding card and the lead's thread name. The Intent tab (`apps/desktop/electron/workbench/thread-intent.ts`) already shows `understanding` from the task state when it is set, and the first message under "Not confirmed yet." when it is not.

So the whole change fits in the lifecycle plugin. pi-gui needs no change.

## Decisions

### 1. Block the plan tool in the lifecycle's `tool_call` handler

The lifecycle plugin already blocks tool calls there (edits, pushes, `create_child_thread`). It adds one case: `event.toolName === "propose_epic_plan"`, the place is active, and `stateOf(place).understanding` is empty or missing -> `{ block: true, reason }`. The reason: "Confirm the epic's understanding first: call set_stage with stage "discuss", a task_name and the understanding. The user confirms it on a card. Then call propose_epic_plan again."

Alternative rejected: a check inside `propose_epic_plan` through a new main bridge call that reads the task state. It needs a new IPC method and spreads the lifecycle rule into the desktop app. A blocked tool never runs, so no card shows and nothing is stored.

### 2. Confirm in discuss with `set_stage` and `stage: "discuss"`

`set_stage` to design is wrong for an epic: the thread would enter design, the lead would start a designer, and the sidebar would say Design. Instead, `set_stage` gets a second path into the existing understanding card: `confirmingInDiscuss = !closing && current.stage === "discuss" && target === "discuss" && understanding !== ""`. It reuses the card, the decision policy (`lead.decide("understanding", ...)`), the no-UI refusal and the reply texts of the `leavingDiscuss` path. A yes sets `next.understanding`. The stage stays discuss.

This works both for a new thread and for a workflow thread that already runs without an understanding: the TASK-470 thread's state is `{"stage": "discuss"}`, so it can make the call.

### 3. Name a workflow thread without the stage tag

`nameLead(p)` becomes `nameLead(p, workflowThread: boolean)`. When `workflowThread` is true, the task has a name and the stage is not done, the name is `sessionName("lead", taskName, undefined, backlogTask)`, which gives "TASK-470: Epic X" or "Epic X". Otherwise the name stays as today. The flag comes from the host's decision policy (`policy.workflowThread`, answered by `apps/desktop/electron/application/app-store.ts` as `this.workflowOf(ref) !== null`):

- in `before_agent_start`: `taskStatePolicy.policy.workflowThread`, read just before;
- at the end of `setStage`: `lead.policy.workflowThread`;
- in the `tool_result` handler for `propose_epic_plan`: a fresh `askPolicy` call, because the plan was just approved and main now answers true.

The sidebar's Workflow badge marks the thread, so the title needs no tag.

## Spikes

- Spike 1 (throwaway test in `/tmp/spike-epic/spike.test.ts` on the lifecycle test harness): a lead in discuss with session name "Session Boundary Error Resume" and a host that says `workflowThread: true`. After a run starts, the name is "[Discuss] Session Boundary Error Resume". `set_stage` with `stage: "discuss"`, `task_name: "Epic X"`, `backlog_task: "TASK-470"` and `understanding: "U"` replies "Stage is now discuss", shows no card, stores `{"stage":"discuss","taskName":"Epic X","backlogTask":"TASK-470"}` without the understanding, and names the thread "[Discuss] TASK-470: Epic X". So a discuss-to-discuss call is accepted today, and the gap is exactly the card, the stored text and the name.
- Read: the real TASK-470 thread's task state (`what-isthis-sessio-dda765/.pi-gui/bundled-plugins/lifecycle/state.json`) is `{"stage":"discuss","stageEnteredAt":...}`. It has no task name and no understanding, so decision 2 covers it.
- Read: `readThreadIntent` returns kind `understanding` whenever the lead's task state has a non-empty `understanding`. Storing the text is enough for the Intent tab.
- Read: main answers the policy event with `workflowThread: this.workflowOf(ref) !== null`, and `approve` saves the workflow before `propose_epic_plan` returns. So a policy query in the `tool_result` handler sees true after an approval.

## Review bar

The checks prove, in the lifecycle plugin with its test harness:
- the block decision of the `tool_call` handler for `propose_epic_plan`;
- the card, the stored task state and the reply of `set_stage` with `stage: "discuss"`;
- the thread name for workflow and non-workflow leads, after a run, a `set_stage` call and a `propose_epic_plan` result;
- the lead prompt text.

They leave out, as accepted risks:
- that pi really skips a tool whose `tool_call` handler returns a block (pi's documented contract, used by the existing guards);
- that the desktop host answers `workflowThread: true` right after an approval (read in the code, not run);
- the Intent tab and sidebar rendering on the real Electron surface (existing behaviour, covered by the thread-intent and sidebar specs).

## Risks

- A lead could confirm in discuss for a task that is not an epic and then move to design. The design move shows the card again. That is harmless.
- An old task past discuss with no understanding cannot call `propose_epic_plan`. No such case is known.
