## Why

The implementer runs on Sonnet 5.5 at medium effort. Anthropic's Sonnet 5.5 guidance says that at low and medium effort, agentic coding runs "sometimes check in before the work is done" and can stop after one part of a multipart task. A worker that stops early in its own thread leaves the lead waiting. The guidance's fix is a system prompt line telling the model to keep working until the requested work is done.

The lead also picks each implementer's effort with one line, "Choose the effort from the difficulty of the work", and no rule. Of the 20 implementer threads started so far, 10 began at `high` on their first attempt, none with a stated reason, although each had an approved design and checked scenarios. Anthropic's guidance is: start agentic coding on well-specified tasks at `medium`, raise effort when the model skipped work, and switch to a stronger model (not more effort) when it was wrong despite full context.

Sources (fetched 2026-12-06):

- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-5 ("Calibrate effort", "Steer initiative and scope")
- https://platform.claude.com/docs/en/build-with-claude/effort
- https://claude.com/blog/claude-model-and-effort-level-in-claude-code

## What Changes

- `plugins/lifecycle/prompts/implementer.md` tells the implementer to keep working until every scenario in its brief passes and is pushed, and to stop early only when it cannot go on without the lead or before a risky step, reporting to the lead when it does.
- `plugins/lifecycle/prompts/lead.md` replaces "Choose the effort from the difficulty of the work" with a rule: `medium` by default, `low` for mechanical work, `high` only after an earlier worker failed a gate or stopped early because it skipped work, and `xhigh` only after a worker at `high` failed the same way. Not for difficulty or open design up front. A worker that was wrong despite full context goes to the user, not to a higher effort.
- The lifecycle plugin refuses a brief whose effort is above its role's default unless the line after the header is `Reason: <text>`. The thread is blocked like any bad brief and reports the error to its lead.

Not changed: the role table (`plugins/lifecycle/roles.json`), the header line format, and how the app tells a lead that a child finished (TASK-22, PR #21).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: adds what the implementer is told about carrying its work through, and the lead's rule for choosing implementer effort.
- `role-models`: a brief that raises effort above its role's default needs a `Reason:` line.

## Impact

- `plugins/lifecycle/prompts/implementer.md`, `plugins/lifecycle/prompts/lead.md`
- `plugins/lifecycle/src/roles.ts`, `plugins/lifecycle/src/assign.ts`, `plugins/lifecycle/extensions/lifecycle.ts`
- `plugins/lifecycle/test/prompts.test.ts`, `plugins/lifecycle/test/assign.test.ts` (new tests; existing `nextAssignment` callers pass the role table)
- Every worker brief after the change. No desktop app code changes.
