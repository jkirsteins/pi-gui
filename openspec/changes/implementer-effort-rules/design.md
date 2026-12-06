## Context

Two parts:

1. Prompt text in `plugins/lifecycle/prompts/implementer.md` and `plugins/lifecycle/prompts/lead.md`. Checked by `plugins/lifecycle/test/prompts.test.ts`, which reads the files and matches lines, as the existing role-instructions scenarios do.
2. A brief rule in the lifecycle plugin: an effort above the role's default needs a `Reason:` line. Briefs are parsed by `parseBrief` in `plugins/lifecycle/src/roles.ts` and turned into a role or a block by `nextAssignment` in `plugins/lifecycle/src/assign.ts`, which `plugins/lifecycle/extensions/lifecycle.ts` calls on every input. A blocked thread already gets a "Brief problem" instruction telling it to report to its parent and stop, so a refused brief reaches the lead through the existing path.

Evidence for the change: of the 20 implementer threads started so far, 10 began at `high` on their first attempt, none with a stated reason, each with an approved design.md and checked scenarios.

## Goals / Non-Goals

**Goals:**

- The implementer does not stop partway to check in.
- Implementers start at `medium`; effort goes up only as an escalation after a worker skipped work.
- A raised effort is visible and justified in every brief, enforced by the plugin rather than by prompt text alone.

**Non-Goals:**

- Changing the role table defaults (`roles.json`), including the lead's and reviewer's `high`.
- Judging whether a reason is a good one. The plugin only requires that one is written.
- App-side notices when a child finishes (TASK-22, PR #21).

## Decisions

### Exact text for `implementer.md`

Insert this bullet right before the bullet that starts "When finished or blocked, report to your parent thread":

```
- Keep working until every scenario in your brief passes and is pushed. Stop early only when you cannot go on without the lead, or before a risky step, and then report to the lead as described below. Do not stop to confirm a plan or to ask a question you can answer yourself.
```

Adapted from Anthropic's suggested line ("Keep working until everything the user asked for is done, and only stop to ask when you can't go on without the user or before a risky step"). "User" becomes "the lead", because a worker's only reader is its lead. The no-unrequested-additions half of Anthropic's suggestion is already covered by "Ideas outside your scenarios go to the lead, not into the code."

### Exact text for `lead.md`

In the Build section, replace the line

```
  Choose the effort from the difficulty of the work; you may not choose the model.
```

with

```
  You may not choose the model. Choose the effort by this rule:
  - `medium` by default. Every brief points at an approved change whose scenarios describe the work.
  - `low` for mechanical work: renames, version bumps, small text or config edits.
  - `high` only when an earlier worker on this task failed a gate or stopped early because it skipped work (did not run a check, skipped a file, gave up partway). Not for difficulty or open design up front.
  - `xhigh` only when a worker at `high` failed the same way.
  - If a worker was wrong although it had full context, more effort will not help: ask the user.
  An effort above the role's default needs a second line, `Reason: <what the earlier worker skipped>`. The plugin refuses a brief without it.
```

Why `medium` by default: Anthropic's Sonnet 5.5 guidance says "For agentic coding and multistep tool use, start at `medium` for well-specified tasks and move to `high` for harder or longer ones." By the time a lead starts an implementer, the design is approved and every scenario has a check, so every brief is well specified. That is also why "open design" is not a reason for `high`: the first draft allowed it, and it would have let a lead justify almost any brief.

Why escalate on skipped work only: the Claude Code blog says to treat effort as a general preference, not a per-task decision, and to raise it when the model "got it wrong by skipping a file, not running the tests, or not double-checking its work". When it "has all the pertinent context and clearly tried and still got it wrong", the answer is a more capable model. The lead cannot choose the model, so that case goes to the user.

Escalating means starting a new implementer with the higher effort: a thread's effort is set once, from its brief.

### Reason line rule in the plugin

- `parseBrief` also reads the brief's second line. If, after the same decoration stripping as the header (backticks, bold markers, quote mark), it is `Reason: <text>` with non-empty text, the parsed brief carries `reason`. A blank second line means no reason: the reason must follow the header directly, so a quoted `Reason:` further down in the brief text does not count.
- The threshold is the role's own default from the role table: an effort whose position in `EFFORTS` is after the table's default for that role needs a reason. Implementer (`medium`) and babysitter (`medium`) need one for `high` and above; reviewer (`high`) for `xhigh` and above. A brief with no effort uses the default and needs none.
- The check needs the role table, so `nextAssignment` takes the table as a required third argument, and `lifecycle.ts` passes the `roleTable` it already loads. Making it required means no caller can skip the check by accident. Existing tests in `assign.test.ts` and `roles.test.ts` that call `nextAssignment` pass the real `roles.json` table, as `roles.test.ts` already loads it.
- A missing reason returns the same blocked assignment as any other bad brief. Error text: `Effort "<effort>" is above the <role> default "<default>". Put "Reason: <why>" on the line right after the header.`
- The reason is not stored or shown elsewhere. It lives in the brief, which is the worker's first message and visible in its thread.

### Tests

- Prompt scenarios: new tests in `plugins/lifecycle/test/prompts.test.ts`, one per scenario, named exactly as in the "Verified by" lines. Use the existing `section()` helper to scope lead checks to the Build section.
- Reason scenarios: new tests in `plugins/lifecycle/test/assign.test.ts`, going through `nextAssignment` with the real `roles.json` table so the block-the-thread behaviour is what is tested.

## Risks / Trade-offs

- [Longer implementer runs at medium] -> Anthropic notes the keep-working line makes low and medium sessions run longer and cost more. Accepted: an unfinished run costs more in lead idle time.
- [A refused brief costs a round trip] -> The blocked worker reports the error to the lead, which starts a corrected one. This relies on the blocked worker reporting; TASK-22 makes that delivery reliable.
- [A lead writes a weak reason] -> Not checked. The reason is visible in the brief, so the reviewer and the user can see it.
- [Prompt tests check wording, not behaviour] -> Same trade-off as the existing role-instructions scenarios. The plugin rule is the part that is enforced.
