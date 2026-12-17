## Why

The lifecycle plugin sets a worker's model once, from the role table, when the worker takes its role. After that the lead cannot change it. When a worker's model keeps failing, the task is stuck until the user opens the worker thread and picks another model by hand. This happened in a real task: OpenAI's content filter stopped the reviewer on `openai-codex/gpt-6.2-sol` twice ("This content was flagged for possible cybersecurity risk") while it reviewed a pull request about the Mermaid sanitizer. The reviewer fallback does not help here. It applies only when the model cannot be set at role assignment, not when later runs fail.

Backlog task: TASK-409.

## What Changes

- The lead gets a new tool, `switch_worker_model`. It names one of the lead's workers by role (designer, implementer, reviewer or babysitter), the model as `provider/model-id`, and a reason. The lead may call it at any stage and at any time, not only after a failure. Any model is allowed if it is known and has a sign-in. There is no allow-list, by the user's decision.
- The tool refuses, before any card and with nothing changed: a thread that is not the lead, an empty reason, a role with no worker in this task, a model that is not known, a model whose provider has no sign-in, and a lead without UI.
- Otherwise the user sees a confirm card in the lead's thread. It shows the worker, its current model, the proposed model and the reason. Only a yes switches. A no or a closed card leaves the worker as it was, and the tool result tells the lead the user declined.
- After a yes, the plugin keeps the switch for the worker. At the worker's next run, the worker's own lifecycle plugin sets the new model, sets the effort it had before again, and shows a visible note in the worker's thread with the old model, the new model and the reason. Role, task and effort do not change.
- If the worker cannot set the model at that run (for example, the sign-in was removed in between), it keeps its model and shows a note that the switch failed.
- Each worker keeps its current model on record (at every run, and when the user picks a model in its thread), so the card can show it.
- The lead's instructions describe the tool, and say to tell the user about each switch in the thread and to name it in the merge-card recap. The reviewer's instructions now say to name the model it ran on whenever that is not its usual one, not only for the fallback. The lead passes that on to the user.

Not changing: the role table and its default models, how a new worker gets its first model, the reviewer fallback at role assignment, and the lead's own model. The comment in `assignRole` "A model the user picks afterwards is left alone" stays true: the plugin changes a worker's model afterwards only after the user said yes on the card.

## Capabilities

### New Capabilities

- `worker-model-switch`: the lead proposes a model switch for one of its workers, the user confirms it on a card, and the worker applies it at its next run with a visible note.

### Modified Capabilities

- `role-instructions`: the lead's instructions describe `switch_worker_model` and the merge-recap rule; the reviewer reports the model it ran on whenever it is not its usual one, which replaces the fallback-only rule.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: the new tool, the apply step in `before_agent_start`, and recording the worker's model (in `before_agent_start` and a new `model_select` handler).
- New `plugins/lifecycle/src/model-switch.ts`: read and write the two local record files in the task folder.
- `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/reviewer.md`.
- Tests: new `plugins/lifecycle/test/lifecycle-worker-model.test.ts`; `plugins/lifecycle/test/prompts.test.ts` gets one new test and one replaced test.
- No change to the desktop app, the session driver or `roles.json`.
