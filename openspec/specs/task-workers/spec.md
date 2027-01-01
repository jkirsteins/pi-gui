# task-workers Specification

## Purpose

Keeps each task to at most one thread per worker role (implementer, reviewer, PR Babysitter), so work for a role always goes to the thread that already has its context, and the sidebar never shows duplicate workers.

## Requirements

### Requirement: The first thread for a role is created and recorded

In a task worktree, a `create_child_thread` call whose prompt is a valid brief for a worker role the task has no thread for SHALL run unchanged. When it succeeds, the plugin SHALL record the role with the new child's session id and child thread id in the task's worker record.

#### Scenario: First brief for a role

- **WHEN** the lead of a task with no workers calls `create_child_thread` with a valid implementer brief and the call returns a child thread
- **THEN** the call is not blocked, its prompt is unchanged, and the worker record holds the implementer with that child's session id and child thread id

#### Scenario: A failed create leaves the role free

- **WHEN** a `create_child_thread` call with a valid implementer brief returns an error and no child thread
- **THEN** no implementer is recorded, and a later implementer brief is allowed

### Requirement: A second thread for a role is refused

A `create_child_thread` call whose brief names a worker role the task already has SHALL be blocked, whichever thread of the task makes it. The block reason SHALL name the existing thread's session id and tell the caller to use `send_message_to_thread` instead. Roles SHALL be counted independently.

#### Scenario: Second brief for the same role

- **WHEN** the task has a recorded implementer and the lead calls `create_child_thread` with another implementer brief
- **THEN** the call is blocked, and the reason contains the recorded implementer's session id and `send_message_to_thread`

#### Scenario: Different roles are independent

- **WHEN** the task has a recorded implementer and the lead calls `create_child_thread` with a reviewer brief and then a babysitter brief
- **THEN** both calls are allowed and the record holds one implementer, one reviewer and one babysitter

#### Scenario: The rule holds across parents

- **WHEN** the lead has created the task's implementer and a babysitter thread in the same worktree calls `create_child_thread` with an implementer brief
- **THEN** the babysitter's call is blocked and the reason names the lead's implementer session id

#### Scenario: Parallel calls in one turn

- **WHEN** one thread makes two `create_child_thread` calls with implementer briefs, and the second call is checked before the first returns
- **THEN** the second call is blocked, and only one implementer is recorded

#### Scenario: Replaying the 2026-12-06 sequence

- **WHEN** the lead creates an implementer, then after each of three implementer reports (with scenarios added to the change twice in between) calls `create_child_thread` with another implementer brief
- **THEN** every call after the first is blocked, and exactly one implementer is recorded at the end

### Requirement: A bad brief is refused before the child exists

A `create_child_thread` call whose brief header cannot be read, names an unknown role or effort, or raises effort above the role's default without a `Reason:` line SHALL be blocked with the same error the child thread would have reported, and nothing SHALL be recorded. A brief for the lead role SHALL be blocked too: a task's lead is the thread the user started.

#### Scenario: Unreadable brief or missing reason

- **WHEN** `create_child_thread` is called with a brief naming an unknown role, again with an implementer brief at effort `high` without a `Reason:` line, and again with a lead brief
- **THEN** all three calls are blocked, the first two reasons contain the brief error, the third says the task already has its lead, and no worker is recorded

### Requirement: The worker record survives restarts and compaction

The worker record SHALL be kept in the lifecycle's task folder in the task worktree, outside git, and SHALL be read from that file on every check, so it holds after the app restarts or the lead's context is compacted.

#### Scenario: Record read back after a restart

- **WHEN** a thread records an implementer, and a fresh plugin instance (a restarted app) is loaded in the same worktree and calls `create_child_thread` with an implementer brief
- **THEN** the call is blocked with the implementer recorded before the restart

#### Scenario: Record file round-trips and is kept out of git

- **WHEN** a worker record is written and read back in a task worktree
- **THEN** the same roles and ids are returned, and `git status` in the worktree does not list the file

### Requirement: The Task state section lists the workers

The Task state message the plugin gives every task thread SHALL list each recorded worker by role and session id, and SHALL say when there are none yet.

#### Scenario: Workers listed

- **WHEN** a task has a recorded implementer and reviewer and the lead starts a turn
- **THEN** the lead's Task state message contains a line per worker naming its role and session id

#### Scenario: No workers yet

- **WHEN** a task has no recorded workers and the lead starts a turn
- **THEN** the lead's Task state message says there are no worker threads yet

### Requirement: An unreachable worker can be replaced

When `send_message_to_thread` addressed to a recorded worker (by its session id or child thread id) fails with an `Unknown thread` error, the plugin SHALL remove that worker from the record, so a new thread for the role can be created. Any other result SHALL leave the record unchanged.

#### Scenario: Archived worker frees its role

- **WHEN** the task has a recorded implementer and `send_message_to_thread` to its session id, or to its child thread id, returns an `Unknown thread` error
- **THEN** the implementer is no longer recorded, and a new implementer brief is allowed and recorded

#### Scenario: Other results keep the worker

- **WHEN** `send_message_to_thread` to the recorded implementer succeeds, or fails with a different error, or an `Unknown thread` error comes back for an id that is not a recorded worker
- **THEN** the implementer is still recorded and a new implementer brief is still blocked

### Requirement: A worker keeps its role when it gets more work

A worker thread that already has its role SHALL keep its role, model, effort and title when it receives a later message, including one that starts with another brief header. Two things may still change at such a run: the model, by a switch the user confirmed, and an implementer's effort, by the raise after a failed scenario check.

#### Scenario: Second brief to an existing worker

- **WHEN** an implementer thread receives a second message by `send_message_to_thread` that starts with a brief header
- **THEN** the plugin does not change its model, thinking level or session name, and its role stays implementer

### Requirement: Child threads without a brief are helpers

In a task worktree, a `create_child_thread` call whose prompt does not start with a brief header SHALL NOT be blocked or changed. Every thread of the task except a helper MAY make such calls, any number of times. Such a call SHALL NOT be recorded in the worker record and SHALL NOT reserve a role. A call outside a task worktree SHALL NOT be blocked or recorded by the task's rules.

#### Scenario: Any thread starts helpers

- **WHEN** in a task worktree the lead calls `create_child_thread` twice with the prompt "Look into the flaky test", and a thread started with an implementer brief calls it once with the same prompt
- **THEN** none of the three calls is blocked, and each call's `prompt` input is still "Look into the flaky test" after the check

#### Scenario: A helper is not recorded

- **WHEN** in a task worktree with no worker record the lead calls `create_child_thread` with the prompt "Look into the flaky test", the call returns child session id `sess-h` and child thread id `thr-h`, and the lead then calls `create_child_thread` with an implementer brief
- **THEN** after the helper call returns, the worker record file does not exist, and the implementer call is not blocked

#### Scenario: Outside a task worktree

- **WHEN** a `create_child_thread` call has a plain prompt, and another has an implementer brief, in a folder that is not a task worktree, while a task implementer is recorded
- **THEN** neither call is blocked and the record is unchanged

### Requirement: Briefed workers keep their rules next to helpers

Briefed `create_child_thread` calls SHALL keep the rules of the requirements "A bad brief is refused before the child exists" and "A second thread for a role is refused", also after a helper was started in the same task.

#### Scenario: Briefed workers keep their rules

- **WHEN** in a task worktree with a recorded implementer, after the lead has started a helper, the lead calls `create_child_thread` with each of `Role: implementer Task: demo`, `Role: wizard | Task: demo`, `Role: implementer | Effort: high | Task: demo` without a `Reason:` line, `Role: lead | Task: demo`, and `Role: implementer | Effort: low | Task: demo`
- **THEN** all five calls are blocked; their reasons contain, in order, "Brief header not understood", "Unknown role", "Reason:", "already has its lead", and the recorded implementer's session id; and the worker record still holds only the first implementer

### Requirement: A helper starts no threads

A helper thread in a task worktree SHALL be refused every `create_child_thread` call, with or without a brief. The reason SHALL say that a helper starts no threads. Nothing SHALL be recorded in the worker record.

#### Scenario: A helper's create calls are refused

- **WHEN** a helper thread in a task worktree calls `create_child_thread` with the prompt "Dig deeper", and again with a reviewer brief
- **THEN** both calls are blocked, both reasons contain "helper", and the worker record file does not exist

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
