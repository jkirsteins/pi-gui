# worker-model-switch Specification

## Purpose

The task lead can switch one of its workers to another model. The user confirms on a card, and the worker applies the switch at its next run with a visible note.

## Requirements

### Requirement: The lead proposes a worker model switch on a card

The lifecycle plugin SHALL register a tool `switch_worker_model` with the parameters `worker` (one of `designer`, `implementer`, `reviewer`, `babysitter`), `model` (`provider/model-id`) and `reason`. The lead MAY call it at any stage. For a valid call, the plugin SHALL ask the user on a confirm card in the lead's thread that names the worker's role, its current model, the proposed model and the reason. A yes SHALL record a pending switch for that worker's session.

#### Scenario: A confirmed switch waits for the worker's next run

- **WHEN** a lead in a task worktree has a reviewer worker with session id `rev-session` whose recorded model is `openai-codex/gpt-6.2-sol`, and at each stage from discuss to monitor it calls `switch_worker_model` with worker `reviewer`, model `claude-bridge/claude-opus-5-5` and reason "OpenAI's content filter stopped two runs", and the user confirms each card
- **THEN** each call shows one confirm card whose title and text together contain "Reviewer", `openai-codex/gpt-6.2-sol`, `claude-bridge/claude-opus-5-5` and the reason, each result says the user confirmed and that the switch applies at the worker's next run, and the pending switch for `rev-session` holds model `claude-bridge/claude-opus-5-5` and that reason
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "a confirmed switch at any stage shows the worker, both models and the reason, and waits for the worker's next run"`

### Requirement: Only the user's yes switches a worker

A no or a closed card SHALL record nothing, and the tool result SHALL say that the user declined.

#### Scenario: A declined or closed card changes nothing

- **WHEN** the lead calls `switch_worker_model` for its reviewer `rev-session` with a known, signed-in model and a reason, the card returns no (as it does when the user declines or closes it), and the reviewer then starts its next run
- **THEN** the result says the user declined and names the reviewer's current model, no pending switch exists for `rev-session`, and the reviewer's run sets no model and shows no switch note
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "a declined or closed card leaves the worker's model unchanged"`

### Requirement: Bad switch requests are refused before any card

The plugin SHALL refuse a `switch_worker_model` call, with no card and no pending switch, when the caller is not the lead, the reason is empty, the named role is not a worker role or has no worker recorded in this task, the model text is not `provider/model-id`, the model registry does not know the model, the model's provider has no sign-in, or the thread has no UI. Each result SHALL say what is wrong and that nothing changed.

#### Scenario: An unknown or signed-out model is refused

- **WHEN** the lead calls `switch_worker_model` for its reviewer with a reason and the model `nope/missing` (unknown to the registry), then `signedout/model` (known, but its provider has no sign-in), then `no-slash`
- **THEN** no card is shown, no pending switch exists, the first result says `nope/missing` is not known, the second says `signedout/model` has no sign-in, and the third says the model must be written as `provider/model-id`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "an unknown or signed-out model is refused before any card"`

#### Scenario: Wrong caller, missing reason, wrong worker or no UI is refused

- **WHEN** an implementer thread and a helper thread each call `switch_worker_model` for the reviewer with a valid model and reason, and a lead whose task records only a reviewer calls it with an empty reason, with worker `babysitter`, with worker `lead`, and without a UI
- **THEN** the implementer's and the helper's results contain "Only the task lead", the lead's results say the reason is missing, that there is no babysitter worker in this task, that `lead` is not a worker, and that the user must confirm on a card and no UI is available, no card is shown and no pending switch exists
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "a switch without a reason, by a non-lead, for a thread that is not one of the lead's workers, or without a UI is refused without a card"`

### Requirement: A worker keeps its current model on record

A thread with a worker role (designer, implementer, reviewer or babysitter) in a task worktree SHALL record its current model as `provider/model-id` for its session at the start of every run, after any pending switch is applied, and whenever a model is selected in it. The lead's card SHALL show the recorded model as the current model, or `unknown` when the worker has no record.

#### Scenario: The card shows the worker's last model

- **WHEN** a reviewer worker with session id `rev-session` starts a run on `openai-codex/gpt-6.2-sol`, the user then picks `openai-codex/gpt-6.2` in its thread, and the lead then calls `switch_worker_model` for the reviewer; and a lead whose implementer has no record calls it for the implementer
- **THEN** the first card shows `openai-codex/gpt-6.2` as the current model, and the second card shows `unknown` as the current model
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "the lead's card shows the model the worker last ran on or the user picked"`

### Requirement: The worker applies a confirmed switch at its next run

At the start of its next run, a worker thread SHALL apply a pending switch for its own session: set the switched model, set again the thinking level it had before the switch, keep its role, task and session name, show one visible note in its thread with its old model, the new model and the reason, and remove the pending switch.

#### Scenario: The worker runs on the new model and shows the note

- **WHEN** a reviewer thread for task "Ship it" with effort high and session id `rev-session` runs on `openai-codex/gpt-6.2-sol`, a pending switch for `rev-session` holds model `claude-bridge/claude-opus-5-5` and reason "OpenAI's content filter stopped two runs", and a message from the lead starts the reviewer's next run; then a second run starts
- **THEN** during the first run's start the model `claude-bridge/claude-opus-5-5` is set and then the thinking level `high`, no role entry is saved and the session name is not changed, one displayed message contains `openai-codex/gpt-6.2-sol`, `claude-bridge/claude-opus-5-5` and the reason, no pending switch exists for `rev-session`, and the second run sets no model and shows no switch note
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "a worker takes the switched model at its next run, keeps its role, task and effort, and shows the note"`

### Requirement: A worker whose new model cannot keep its effort says so

When the worker's thinking level after the switch differs from the level it had before (because the new model does not support that level), the worker's note SHALL name the earlier effort and the effort it now runs at, and SHALL NOT say that its effort is unchanged.

#### Scenario: The new model supports no thinking

- **WHEN** a reviewer thread at effort high on `openai-codex/gpt-6.2-sol` has a pending switch to `openai/gpt-4.1-mini` with a reason, and in that thread setting any thinking level while on `openai/gpt-4.1-mini` leaves the level `off`, and the reviewer's next run starts
- **THEN** the model `openai/gpt-4.1-mini` is set, and one displayed message contains `openai-codex/gpt-6.2-sol`, `openai/gpt-4.1-mini`, the reason, `high` and `off`, and does not contain "effort are unchanged"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "a worker whose new model cannot keep its effort names both efforts in the note"`

### Requirement: A switch the worker cannot set leaves its model

When the switched model cannot be set in the worker's thread (unknown there, or no sign-in), the worker SHALL keep its model, show one visible note that the switch failed and that it stays on its current model, and remove the pending switch.

#### Scenario: The worker cannot set the switched model

- **WHEN** a reviewer thread running on `openai-codex/gpt-6.2-sol` has a pending switch to `claude-bridge/claude-opus-5-5`, and setting that model is refused in the reviewer's thread when its next run starts
- **THEN** the reviewer's model stays `openai-codex/gpt-6.2-sol`, one displayed message says the switch to `claude-bridge/claude-opus-5-5` failed and names `openai-codex/gpt-6.2-sol`, and no pending switch exists
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "a switch the worker cannot apply leaves its model and says so in its thread"`
