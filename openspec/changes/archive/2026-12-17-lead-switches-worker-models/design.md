# Design

## Context

See proposal.md for why. The lead and its workers are separate pi sessions. Each runs its own copy of the lifecycle extension. The lead's process cannot call `pi.setModel` for another session. So the main question was: how does the lead change the model of another thread?

I read these facts from the code on 2026-12-16:

- `assignRole` in `plugins/lifecycle/extensions/lifecycle.ts` sets a worker's model once, with `ctx.modelRegistry.find` and `pi.setModel`, then `pi.setThinkingLevel(target.effort)`. The role is saved as a `lifecycle-role` entry with role, task and effort.
- The lead knows its workers from `.pi-gui/bundled-plugins/lifecycle/workers.json` (`readWorkers`). Only the plugin writes it, in the lead's process, when `create_child_thread` returns. It maps a role to `{ sessionId, threadId, createdAt }`. This file is the list of "the lead's own workers in this task". A worker shares the lead's worktree, so it can read files in the same task folder.
- The desktop app already has `driver.setSessionModel(ref, { provider, modelId })` (`packages/pi-sdk-driver/src/session-supervisor.ts`), used by the user's model picker. A plugin can reach main through a `pi-gui:*` event that `apps/desktop/electron/orchestration/orchestration-runtime.ts` forwards over a bridge to `main.ts` (as `pi-gui:archive-task` does). But the driver has no call to show a visible note in another thread, and this path would add code to the orchestration extension, the runtime bridge, the main bridge and the app store, plus Electron tests.
- A run started by a thread message raises no `input` event, but it does raise `before_agent_start`. The plugin already uses this hook to assign roles from thread messages.
- pi-gui shows a model set by an extension with `pi.setModel` without a reload (comment at `session-supervisor.ts` line 3663).

## Spikes

Spike 1, run in `/tmp/spike-model-switch/spike.mjs` on 2026-12-16, with the repository's installed `@earendil-works/pi-coding-agent` SDK. It built a real `AgentSession` with an in-memory session, three fake providers (`fakea` and `fakeb` with an API key, `noauth` without one) and an inline extension. Results:

1. Run 1 called `fakea/m`. Before run 2, the extension called `pi.setModel(fakeb/m)` inside `before_agent_start`. It returned `true`, `ctx.model` was `fakeb/m` at once, and run 2 called `fakeb/m`. So a model set in `before_agent_start` applies to that same run.
2. `pi.setModel` fired `model_select` (source `set`) in the extension. A host call `session.setModel(...)`, which is what pi-gui's model picker does through `driver.setSessionModel`, also fired `model_select`. So a worker hears every model change in its own thread.
3. For `noauth/m`, `ctx.modelRegistry.hasConfiguredAuth(model)` was `false`, `pi.setModel` returned `false`, and the model stayed `fakeb/m`. For `nope/m`, `ctx.modelRegistry.find` returned `undefined`. So both checks are available to an extension, and a refused `setModel` changes nothing.
4. `pi.setModel` can change the thinking level for the new model (`_getThinkingLevelForModelSwitch` in `agent-session.js`). After `pi.setThinkingLevel("high")` the session's level was `high`. So the worker must set its old level again after the switch to keep its effort.
5. A message sent with `pi.sendMessage({ display: true })` inside `before_agent_start` was in the context of that same run's model call. So the worker's note is visible in its thread and the worker's model reads it.

## Goals / Non-Goals

**Goals:**

- The lead can propose a switch for any of its workers, to any known and signed-in model, at any stage, with a reason.
- The user confirms each switch on a card in the lead's thread before anything changes.
- The worker runs on the new model from its next run, keeps role, task and effort, and shows a note.
- Honest behaviour when the model turns out not to be usable in the worker's thread.

**Non-Goals:**

- An allow-list or any restriction beyond "known and signed in" (rejected by the user).
- Switching the lead's own model, or threads that are not this lead's workers.
- Changing the role table, the first model of a new worker, or the reviewer fallback at role assignment.
- Interrupting a worker's run that is in progress. The switch waits for its next run.

## Decisions

### The worker applies the switch itself

The lead's process writes a pending switch into the task folder. The worker's own lifecycle extension applies it at the start of its next run, in `before_agent_start`, with `pi.setModel`, the same call `assignRole` uses. Spike 1 shows the model applies to that run.

Alternative: the app path (`pi-gui:*` event -> orchestration bridge -> main -> `driver.setSessionModel`). It switches at once and checks the model in the worker's own session. Rejected: it needs new code in four desktop layers plus a new driver call for the visible note, and it would be verified only on Electron. The chosen path stays inside the plugin and is checked by plugin tests. It also keeps the "next turn" semantics the user confirmed.

### Files

Both files live in the task folder (`taskDir(root)`, which is out of git through `keepOutOfGit`). Each file has one writer, so parallel workers and the lead never write the same file.

- `model-switches/<sessionId>.json`: `{ "model": "provider/model-id", "reason": "..." }`. The lead writes it after the user's yes. The worker deletes it when it applies it.
- `worker-models/<sessionId>.json`: `{ "model": "provider/model-id" }`. Only the worker with that session id writes it.

New module `plugins/lifecycle/src/model-switch.ts`:

```ts
export interface ModelRef {
  provider: string;
  modelId: string;
}
export interface PendingSwitch {
  model: string;
  reason: string;
}
/** "provider/model-id", split at the first "/". Undefined when either part is empty. */
export function parseModelRef(text: string): ModelRef | undefined;
export function readPendingSwitch(root: string, sessionId: string): PendingSwitch | undefined;
export function writePendingSwitch(root: string, sessionId: string, value: PendingSwitch): void;
export function clearPendingSwitch(root: string, sessionId: string): void;
export function readWorkerModel(root: string, sessionId: string): string | undefined;
export function writeWorkerModel(root: string, sessionId: string, model: string): void;
```

The write functions create the folder and call `keepOutOfGit(root)`, as `writeWorkers` does. The read functions return `undefined` for a missing or unreadable file.

### The tool, in the lead's process

`switch_worker_model`, registered next to `switch_task_kind`. Parameters: `worker` (enum `designer`, `implementer`, `reviewer`, `babysitter`), `model` (string), `reason` (string), all required. Steps, each refusal ending with "Nothing changed." and showing no card:

1. Lifecycle not active -> "The task lifecycle is not active in this folder."
2. Assignment is not the lead -> "Only the task lead switches a worker's model. Report to your parent thread instead."
3. Trimmed reason empty -> `switch_worker_model needs a "reason".`
4. `worker` is not one of the four roles -> "`<worker>` is not a worker. Name one of designer, implementer, reviewer, babysitter."
5. No worker recorded for that role in `readWorkers(root)` -> "There is no <worker> worker in this task."
6. `parseModelRef(model)` is undefined -> "Write the model as `provider/model-id`."
7. `ctx.modelRegistry.find` is undefined -> "Model `<model>` is not known."
8. `ctx.modelRegistry.hasConfiguredAuth(found)` is false -> "Model `<model>` has no sign-in. The user can sign in with /login <provider>."
9. No UI -> "The user must confirm a model switch on a card, and no UI is available."

Then `ctx.ui.confirm(title, text, { signal })`:

- Title: `Switch the <Role label> to <model>?` (`roleLabel` from `src/roles.ts`).
- Text, one line each: `Worker: <Role label> (session id <sessionId>)`, `Current model: <recorded model or "unknown">`, `Proposed model: <model>`, `Reason: <reason>`, then "The worker keeps its role, task and effort. The new model applies from its next run."

A false answer or an aborted signal -> "The user declined the switch. The <Role label> stays on <current>. Nothing changed." A yes -> `writePendingSwitch` and the result "The user confirmed. The <Role label> (session id <id>) runs on <model> from its next run, with the same role, task and effort. If it is idle, send it a message with send_message_to_thread to start that run. Tell the user in this thread, and name this switch in the summary for the merge card."

The lead's process checks the model with its own registry. The worker runs in the same project with the same plugins and the same sign-ins, so the result is the same in nearly every case. The worker's `pi.setModel` is the final check (next section).

### The apply step, in the worker's process

In `before_agent_start`, after the existing `assignRole` call for thread messages and before the system prompt sections are built. It runs only when the place is active and the assignment is a role other than lead.

1. `pending = readPendingSwitch(root, ownSessionId)`. None -> skip to step 5.
2. `clearPendingSwitch(root, ownSessionId)`, so a failed switch is not tried at every run.
3. `old = ctx.model ? "<provider>/<id>" : "unknown"`. `level = pi.getThinkingLevel()`. Find the model with `parseModelRef` and `ctx.modelRegistry.find`, then `ok = await pi.setModel(found)`.
4. If `ok`: `pi.setThinkingLevel(level)`, then `pi.sendMessage({ customType: "lifecycle-model-switch", content: "The task lead switched this thread's model from <old> to <new>. Reason: <reason>. Role, task and effort are unchanged.", display: true })`. If not: the same customType with "The task lead's switch to <new> failed: the model is unknown or has no sign-in in this thread. This thread stays on <old>. Reason given for the switch: <reason>. Tell your lead in your report.", `display: true`.
5. Record `ctx.model` with `writeWorkerModel(root, ownSessionId, "<provider>/<id>")` when `ctx.model` is set.

The assignment, the `lifecycle-role` entry and the session name are not touched.

A new handler `pi.on("model_select", (event, ctx) => ...)` records `event.model` with `writeWorkerModel` when the place is active and the assignment is a role other than lead. This catches a model the user picks in the worker's thread between runs.

### Prompts

- `lead.md`, new section `## Worker models` after `## Build`: when a worker's model keeps failing (for example a provider refuses its runs) or another model fits the work better, call `switch_worker_model` with the worker's role, the model as `provider/model-id` and a `reason`, at any stage. The user confirms on a card. After a yes, the switch applies from the worker's next run: send the worker a message to start it. Tell the user in this thread which worker was switched, from which model to which and why, and name every switch in the `summary` for the merge card. If the user declines, do not propose the same switch again unless the user asks.
- `lead.md` Review: replace the fallback line with "If the reviewer's report says it ran on a model other than its usual one, tell the user which model the review ran on and why."
- `reviewer.md`: replace the fallback sentence with "If your thread says you run on a model other than your usual one (the fallback model, or a model the lead switched you to), name the model you ran on in the report."

## Risks / Trade-offs

- The lead could move the reviewer off its independent vendor, or raise cost. The user accepted this. The card and the recap note are the guard.
- The worker's current model on the card can be `unknown` for a worker that has not started a run since this change, or old if the worker's session is not loaded when the user picks a model. The card says `unknown` rather than guess.
- A worker that is in the middle of a run keeps its old model until that run ends. The lead must send a message to start the next run.
- The pending switch file is not protected by the edit guard. A worker could write one for itself with bash or the edit tools from build onwards. No one asked for this guard, and bash bypasses the edit guard anyway.
- If the worker's thread cannot set the model after the user said yes, the user sees the failure only in the worker's thread, and the lead learns it from the worker's report.

## Review bar

The scenario checks prove the plugin's logic and state, with a fake `pi` and a fake model registry: the tool's refusals and their order before the card, what the card shows, the pending switch file, the worker's apply step (which model and thinking level it sets, the note, the cleared file, the unchanged role), the recorded current model, and the prompt texts.

They leave out, as accepted risks:

- That the real pi runtime uses a model set in `before_agent_start` for that same run, that `model_select` fires for the model picker, and that the note reaches the model. Spike 1 showed all three on the installed SDK. No scenario check runs the real runtime.
- How pi-gui renders the confirm card and the note, and that the model picker shows the new model. Not checked on Electron.
- That the lead's model check matches the worker's in every setup.
