## ADDED Requirements

### Requirement: A lead can start a helper on a chosen model and effort

`create_child_thread` SHALL take an optional `model` (`provider/model-id`) and an optional `effort` for a helper that a task lead starts. When either is given, the decision type `worker_model` SHALL decide who accepts it: on Ask me the user, on one confirm card, and on Lead decides the lead, in `lead_decisions`. Only an accepted call SHALL create the thread. With neither given, there SHALL be no card and the helper SHALL start on the user's defaults.

#### Scenario: One card names the choice and only a yes lets the call run

- **WHEN** on Ask me a task lead calls `create_child_thread` with the prompt "Look into the flaky test" and the effort `high`, then with the model `claude-bridge/claude-opus-5-5`, then with both, and the user confirms each card; then with both again, and the card returns no, as it does when the user declines or closes it; then with neither
- **THEN** each of the first four calls shows exactly one card of the type `worker_model`, which contains each given value and "Look into the flaky test", and the fifth call shows no card
- **AND** the first three calls are allowed and the app gets an approval with exactly the given values
- **AND** the fourth call is blocked, its reason says that the user declined and that no thread was created, and the app gets no approval
- **AND** the fifth call is allowed and the app gets no approval

#### Scenario: On Lead decides the lead's decision replaces the card

- **WHEN** on Lead decides a task lead calls `create_child_thread` for a helper with a model and an effort, first with no `lead_decisions`, then with an empty `cost`, then with why, cost and impact, and the third call creates a child
- **THEN** no call shows a card
- **AND** the first two calls are blocked, and their reasons name `lead_decisions.worker_model`
- **AND** the third call is allowed, and after its result there is exactly one `pi-gui.decision` entry, with the type `worker_model`, `decidedBy` "lead", the given why, cost and impact, and a what that names the model and the effort

### Requirement: Bad helper settings are refused before any card

A `create_child_thread` call with a `model` or an `effort` SHALL be refused, with no card and no thread, when the effort is unknown, the model is malformed, unknown or has no sign-in, the prompt has a worker header, another tool (such as a codemode script) made the call, the caller is not the task lead, or the user must confirm and there is no UI. Each refusal SHALL say what is wrong and that no thread was created. The app SHALL refuse every such call that the lifecycle plugin did not approve.

#### Scenario: Each bad call is blocked with its reason

- **WHEN** a task lead calls `create_child_thread` with the effort `turbo`, then with the models `no-slash`, `nope/missing` (not known) and `signedout/model` (no sign-in), then with the prompt `Role: reviewer | Task: demo` and the effort `low`, then from a codemode script for a helper with the effort `high`; an implementer thread calls it for a helper with the effort `high`; and a lead with no UI calls it for a helper with the effort `high`
- **THEN** every call is blocked with no card and no approval, and each reason contains "No thread was created"
- **AND** the reasons say, in order, which efforts exist, that the model must be written as `provider/model-id`, that `nope/missing` is not known, that `signedout/model` has no sign-in, that a worker takes its model and effort from its role, that the lead must call `create_child_thread` directly, that only the task lead can do this, and that no UI is available
- **AND** a later call of the lead with the prompt `Role: reviewer | Task: demo` and no settings is allowed

#### Scenario: The app refuses settings that nobody approved

- **WHEN** the app's `create_child_thread` tool runs in a thread where the lifecycle plugin approved nothing, once with an `effort`, once with a `model` and once with only a prompt
- **THEN** the first two calls fail with a text that says only a task lead can set them for a helper in a task worktree, and no child is created for them
- **AND** the third call creates a child with no settings

### Requirement: A helper's chosen settings hold from its first run

An accepted model and effort SHALL apply from the helper's first request, and the helper's pickers SHALL show them as picks. When the model does not support the effort, the thread SHALL use the nearest supported level. This SHALL also hold for a model whose provider an extension registers only when the session starts.

#### Scenario: A confirmed helper runs its first request on the chosen settings

- **WHEN** in the desktop app the default is the model `scripted` at effort `low`, a task lead calls `create_child_thread` for a helper with the model `scripted-test/other` and the effort `high`, and the user confirms the card
- **THEN** there is no child thread while the card is open, and one after the user confirms
- **AND** the helper's first request to the model server asks for the model `other` with the effort `high`
- **AND** in the helper's thread the model picker shows `other` and the effort picker shows High, and neither is on Default

#### Scenario: A late provider keeps the asked effort

- **WHEN** an extension registers a provider with a thinking model only at session start, and the driver creates one session on that model with the effort `high`, one with `max`, which the model does not support, and one with no effort while the default effort is `high`
- **THEN** each session is on that model at the level `high`
