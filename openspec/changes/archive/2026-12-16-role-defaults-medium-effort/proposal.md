## Why

Lifecycle roles cost tokens on the user's plans. The designer and the lead run at high effort and use about two thirds of plan spend. In our logs a designer at medium used about 4 to 5x fewer tokens than at high, for a small quality loss. The babysitter runs on Opus, but it only watches CI and pushes small fixes, so Sonnet is enough. This is TASK-423.1, a subtask of TASK-423 ("Cut lifecycle token cost").

## What Changes

- `plugins/lifecycle/roles.json`: the designer and the lead default to effort `medium` (was `high`). Both stay on `claude-bridge/claude-opus-5-5`.
- `plugins/lifecycle/roles.json`: the babysitter runs on `claude-bridge/claude-sonnet-5-5` (was Opus). Its effort stays `medium`.
- The existing reason rule now applies to a designer at `high`: a designer brief at `high` needs a `Reason:` line after the header. No code change is needed, because the rule already compares with each role's own default.
- `plugins/lifecycle/prompts/lead.md`, Design section: the lead starts a designer at `medium` by default, and at `high` only for a hard or broad design or after a designer skipped work and failed a gate. `high` needs a `Reason:` line.
- Tests that hard-code the old defaults or brief a designer at `high` are updated.

The table's `lead` entry has no effect on real lead threads until a follow-up applies it. The user chose to ship the table change only; the follow-up is filed under TASK-423.

Unchanged: the implementer (Sonnet, medium), the reviewer (GPT-6.2 Sol, high, Opus fallback) and the gate (Opus, medium).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-models`: the lead and the designer default to medium, the babysitter runs on Sonnet, and a designer at high needs a reason. Three requirements that assert old values are replaced by two new ones.
- `role-instructions`: the lead's instructions give a rule for the designer's effort.

## Impact

- `plugins/lifecycle/roles.json`
- `plugins/lifecycle/prompts/lead.md`
- `plugins/lifecycle/test/roles.test.ts`, `assign.test.ts`, `role-guard.test.ts`, `prompts.test.ts`
- Out of scope: TASK-423.2 (an epic-workflow lead at high effort), prompt caching (TASK-423.3), the gate on Haiku (TASK-423.4), implementer low-then-high retry (TASK-423.5), per-role overrides in Settings (TASK-181), and the implementer and reviewer models.
