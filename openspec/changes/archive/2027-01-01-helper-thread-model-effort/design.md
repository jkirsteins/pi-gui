## Context

`create_child_thread` is an app tool (`createCreateChildThreadTool` in `orchestration-runtime.ts`). The lifecycle plugin guards it in a `tool_call` hook. The app knows how to create a thread. The plugin knows who is the lead, what a helper is, and how to ask through a decision type.

## Decisions

### 1. The gate is in the plugin's `tool_call` hook

The hook runs before the tool. It can wait for a card and then block the call. A blocked call is a failed tool call, so nothing is created.

Order of steps in the hook for `create_child_thread`:

1. The checks of today: active place, not a helper, `createDecision`. A bad or second worker brief keeps its refusal of today.
2. With no `model` and no `effort`: go on as today.
3. Refuse a caller that is not the lead.
4. Refuse a worker header. This comes before `reserved.set`, so a refused call reserves no role. Then refuse a call with `parentToolCallId`. pi sets it on every call that another tool makes, such as a codemode script. Such a tool can stop its call while the card is open, and a hook cannot see that.
5. Check the effort against `EFFORTS`, then the model as `switchWorkerModel` does: `parseModelRef`, `modelRegistry.find`, `hasConfiguredAuth`.
6. `decider(ctx)` and `lead.decide("worker_model", ...)`. Refuse a missing or incomplete decision.
7. On Ask me: refuse with no UI, else show one `ctx.ui.confirm` with `decisionType: "worker_model"` and `signal: ctx.signal`.
8. Send the approval (decision 2).

Steps 3 to 5 have no `await`. The path of a worker brief has no new `await` before its reservation, so the rule for parallel calls holds.

Card title: `Start a helper on <model> at effort <effort>?`, `Start a helper on <model>?` or `Start a helper at effort <effort>?`. Card text: `Model:` and `Effort:`, each with the value or `your default`, and `Task:` with the whole prompt. The driver gives a saved answer to the next card with the same text, so the card must hold all that the user approves.

Every refusal ends with "No thread was created."

Rejected: a card in the tool's own `execute`. The app does not know the thread's role, and it would need a second copy of the decision rules.

### 2. The app uses the settings only with the plugin's approval

After a yes, the plugin emits `pi-gui:helper-settings` on `pi.events` with `sessionId`, `toolCallId` and `settings` (`model` as provider and model id, `effort`). The orchestration runtime keeps it by tool call id, for its own session only. `execute` takes and removes the entry. `tool_execution_end` removes it too, because a call stopped before it runs never reaches `execute`.

When a call has `model` or `effort` and no approval, `execute` throws: "Only a task lead sets a model or an effort, and only for a helper in a task worktree. No thread was created." This one rule covers a thread outside a task worktree and an app with the lifecycle plugin off. The parameters stay visible there, and they never do nothing in silence.

Rejected: hide the parameters by thread. The tool is registered before the thread's role is known.

### 3. The settings are create options and picks

`createChildThreadRecord` puts the settings over `buildCreateSessionOptions` as `initialModel` and `initialThinkingLevel`. Right after `seedSession`, and before the prompt is sent, it calls `recordPick` for each value. The helper then looks like a New thread with picks: the pickers show the values, and a later reset to Default gives the user's defaults. A value that was not given is not a pick and stays on Default.

`assignRole` does not touch a helper's model or effort, so nothing resets them.

The create options carry no billing type for a chosen model. `CreateSessionOptions.billing` is then set by the default rule, as for any thread where nobody picked one: the plan when its sign-in is ready.

### 4. The driver sets the effort again after a late model

`createSession` sets the model again when its provider is registered only at session start, as a later copy of pi-claude-bridge does. By then pi has already fitted the effort to no model, which gives `off`. After `appendModelChange` in that branch, call `applySessionThinkingLevel` with `initialThinkingLevel`, else the model's own level from the settings, else the default level, as `applyThinkingPick` does. That function picks the nearest supported level.

### 5. The decision entry follows the created thread

On Lead decides, the hook keeps the decision by tool call id. `tool_result` posts it with `lead.post` when the result names a child. `tool_execution_end` drops it, like a reservation. So a failed create shows no "Decided by the lead" entry.

### 6. The tool-finished path needs no change

`handleCreateChildThreadToolResult` can create a child from a finished event. It stops when the event is not a success, and a refusal is never a success. A successful call carries `childThreadId` and takes the early return. So this path cannot create a thread after a refusal and cannot lose the settings.

## Spikes

All ran in a clone in the scratch folder, with a prototype of decisions 1 to 4.

| Question | Result |
| --- | --- |
| Can a `tool_call` hook wait for a card and then allow the call? | Yes. In the real Electron app the card showed, and no child existed while it was open. After Confirm there was one child. |
| Do the settings hold? | Yes. The helper ended its first run on `scripted-test/other` at `high`, with both picks saved. The default was `scripted-test/scripted` at `low`. The spike did not record the effort field of the request itself; the Electron check does. |
| What does a declined card do? | No child was created. The call failed with "The user declined. No thread was created." |
| Do parallel calls keep one thread per role? | Yes. pi runs the hooks of one batch in order (`agent-loop.js`, `executeToolCallsParallel`). Codemode calls do overlap: five at once, with two helpers with settings and two reviewer briefs, gave one card at a time and exactly one reviewer. (Since review round 2, a codemode call with settings is refused.) The second reviewer got the refusal of today. |
| What does the app do with no approval? | In the same batch an implementer brief with an effort had no approval in the prototype. `execute` refused it and no child was created. |
| Does a late provider keep the effort? | No. Asked `high`, got `off`. With a default of `high` and no asked effort, also `off`. With decision 4 both gave `high`, and asking `max` on a model without it gave `high`. The 19 tests in three related driver test files still passed. |

Not run as a spike: the Lead decides path. It uses `decider`, as `switch_worker_model` does today.

## Review bar

The checks prove:

- The gate: who may ask, what is refused before a card, what the card says, and what each answer does. These run with a fake pi and a fake card.
- The app refuses settings that have no approval.
- In the real Electron app with a scripted model: the card, the model and effort of the helper's first request, and the text of its pickers.
- The driver keeps the effort for a late provider, and picks the nearest level.
- The texts in Settings and in the lead's instructions.

The checks leave out, as accepted risk:

- A run on a real provider.
- Whether a real lead follows the new instruction.
- Codemode calls in the real app, and parallel cards. A spike covered them once.
- The look of the card and the decision entry. Both exist today.
- The phone app.

## Risks

- While a card is open, the other tool calls of the same batch wait. The same is true for every card today.
