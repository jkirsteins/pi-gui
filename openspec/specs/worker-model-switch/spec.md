# worker-model-switch Specification

## Purpose

The task lead can switch one of its workers to another model. The switch needs approval, and the worker applies it at its next run with a visible note. A switch is **approved** when the user confirms it on a card, or when the lead decides it because "Worker model switch" is "Lead decides" (see `lead-decisions`).

## Requirements

### Requirement: The lead proposes a worker model switch

The lifecycle plugin SHALL register a tool `switch_worker_model` with the parameters `worker` (one of `designer`, `implementer`, `reviewer`, `babysitter`), `model` (`provider/model-id`) and `reason`. The lead MAY call it at any stage. An approved switch SHALL be recorded as pending for that worker's session, with the model and the reason.

#### Scenario: A switch is approved

- **WHEN** the lead proposes a switch and it is approved
- **THEN** the result says who approved it and that the switch applies at the worker's next run, and the switch is pending

### Requirement: The user sees the switch on a card

When the user decides, the plugin SHALL ask on a confirm card in the lead's thread. The card SHALL name the worker's role, its current model, the proposed model and the reason.

#### Scenario: A lead proposes a switch the user decides

- **WHEN** the lead makes a valid call
- **THEN** one confirm card shows the role, both models and the reason

### Requirement: Only an approved switch changes a worker

A no or a closed card SHALL record nothing, and the tool result SHALL say that the user declined and name the worker's current model.

#### Scenario: The user declines or closes the card

- **WHEN** the user declines or closes the card
- **THEN** no switch is pending, and the worker's next run keeps its model and shows no switch note

### Requirement: A bad model is refused before any card

The plugin SHALL refuse a call, with no card and no pending switch, when the model text is not `provider/model-id`, the model registry does not know the model, or its provider has no sign-in. The result SHALL say what is wrong and that nothing changed.

#### Scenario: The model cannot be used

- **WHEN** the lead names a model that is unknown, signed out or wrongly written
- **THEN** the call is refused and the result says which of these is wrong

### Requirement: Only the lead switches a worker of its task

The plugin SHALL refuse a call, with no card and no pending switch, when the caller is not the lead, or the named role is not a worker role or has no worker recorded in this task. The result SHALL say what is wrong and that nothing changed.

#### Scenario: Another thread calls the tool

- **WHEN** a worker or a helper calls the tool
- **THEN** it is refused, and the result says only the task lead may call it

#### Scenario: The task has no such worker

- **WHEN** the lead names a role that is no worker role, or that has no recorded worker
- **THEN** it is refused, and the result says so

### Requirement: A switch needs a reason and a way to ask

The plugin SHALL refuse a call, with no card and no pending switch, when the reason is empty, or when the user has to decide and the thread has no window to ask in. The result SHALL say what is wrong and that nothing changed.

#### Scenario: The reason is missing

- **WHEN** the lead calls the tool with an empty reason
- **THEN** it is refused, and the result says the reason is missing

#### Scenario: There is no window

- **WHEN** the user has to decide and the thread has no window
- **THEN** it is refused, and the result says the user must confirm on a card

### Requirement: A worker keeps its current model on record

A worker thread (designer, implementer, reviewer or babysitter) in a task worktree SHALL record its current model as `provider/model-id` for its session at the start of every run, after any pending switch is applied, and whenever a model is selected in it. The card SHALL show the recorded model as current, or `unknown` without a record.

#### Scenario: The user picks another model in the worker's thread

- **WHEN** the user picks a model in a worker's thread and the lead then proposes a switch
- **THEN** the card shows that model as current

#### Scenario: A worker has no record

- **WHEN** the lead proposes a switch for a worker without a recorded model
- **THEN** the card shows `unknown` as current

### Requirement: The worker applies an approved switch at its next run

At the start of its next run, a worker thread SHALL apply a pending switch for its own session: set the new model, set again the thinking level it had before, keep its role, task and session name, and remove the pending switch.

#### Scenario: The next run starts

- **WHEN** a worker with a pending switch starts its next run
- **THEN** it runs on the new model at the same effort, with its role and name unchanged

#### Scenario: A later run starts

- **WHEN** the worker starts another run after the switch
- **THEN** no model is set and no switch note is shown

### Requirement: The worker's thread shows a switch note

A worker that applies a switch SHALL show one visible note with its old model, the new model and the reason.

#### Scenario: A switch is applied

- **WHEN** the worker applies a pending switch
- **THEN** one note names both models and the reason

### Requirement: A worker whose new model cannot keep its effort says so

When the thinking level after the switch differs from the level before, because the new model does not support it, the note SHALL name the earlier effort and the effort it now runs at, and SHALL NOT say that its effort is unchanged.

#### Scenario: The new model supports no thinking

- **WHEN** a worker at effort high is switched to a model without thinking
- **THEN** the note names the effort high and the effort it now runs at

### Requirement: A switch the worker cannot set leaves its model

When the new model cannot be set in the worker's thread (unknown there, or no sign-in), the worker SHALL keep its model, show one visible note that the switch failed and that it stays on its current model, and remove the pending switch.

#### Scenario: The worker cannot set the new model

- **WHEN** the worker starts its next run and the new model is refused there
- **THEN** it runs on its old model, and the note names the failed model and the old one
