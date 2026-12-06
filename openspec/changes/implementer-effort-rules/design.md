## Context

Prompt-only change in the lifecycle plugin. Two files change: `plugins/lifecycle/prompts/implementer.md` and `plugins/lifecycle/prompts/lead.md`. Their text is checked by `plugins/lifecycle/test/prompts.test.ts`, which reads the files and matches lines, as the existing role-instructions scenarios do.

## Goals / Non-Goals

**Goals:**
- The implementer does not stop partway to check in.
- The lead picks implementer effort by a written rule that follows Anthropic's guidance, and says why when it leaves `medium`.

**Non-Goals:**
- Changing the role table defaults (`roles.json`), the lead's or reviewer's effort, or the brief header format.
- App-side notices when a child finishes (TASK-22, PR #21).
- Effort for roles other than the implementer.

## Decisions

### Exact text for `implementer.md`

Insert this bullet right before the bullet that starts "When finished or blocked, report to your parent thread":

```
- Keep working until every scenario in your brief passes and is pushed. Stop early only when you cannot go on without the lead, or before a risky step, and then report to the lead as described below. Do not stop to confirm a plan or to ask a question you can answer yourself.
```

Adapted from Anthropic's suggested line ("Keep working until everything the user asked for is done, and only stop to ask when you can't go on without the user or before a risky step"). "User" becomes "the lead", because a worker's only reader is its lead. The second paragraph of Anthropic's suggestion (no unrequested additions) is already covered by "Ideas outside your scenarios go to the lead, not into the code."

### Exact text for `lead.md`

In the Build section, replace the line

```
  Choose the effort from the difficulty of the work; you may not choose the model.
```

with

```
  You may not choose the model. Choose the effort by this rule:
  - `medium` by default, for any work the change's scenarios fully describe.
  - `low` for mechanical work: renames, version bumps, small text or config edits.
  - `high` only when a worker at a lower effort failed a gate or stopped early because it skipped work (did not run a check, skipped a file, gave up partway), or when the brief leaves real design decisions to the worker.
  - `xhigh` never on a first attempt.
  - If a worker was wrong although it had full context, more effort will not help: ask the user.
  For any effort other than `medium`, say why in the brief, on the line after the header.
```

Why `medium` by default: Anthropic's Sonnet 5.5 guidance says "For agentic coding and multistep tool use, start at `medium` for well-specified tasks and move to `high` for harder or longer ones." Our briefs are well specified: every scenario has a check.

Why escalate on skipped work and not on difficulty up front: the Claude Code blog says to treat effort as a general preference, not a per-task decision, and to raise it when the model "got it wrong by skipping a file, not running the tests, or not double-checking its work". When it "has all the pertinent context and clearly tried and still got it wrong", the answer is a more capable model. The lead cannot choose the model, so that case goes to the user.

### Tests

New tests in `plugins/lifecycle/test/prompts.test.ts`, one per scenario, named exactly as in the scenarios' "Verified by" lines. Use the existing `section()` helper to scope lead checks to the Build section. Match the key phrases case-insensitively, so harmless rewording of surrounding text does not break them, but the rule's content does.

## Risks / Trade-offs

- [Longer implementer runs at medium] -> Anthropic notes the keep-working line makes low and medium sessions run longer and cost more. Accepted: an unfinished run costs more in lead idle time.
- [Prompt tests check wording, not behaviour] -> Same trade-off as the existing role-instructions scenarios. Behaviour cannot be checked without a live model run, which is not a scenario check.
