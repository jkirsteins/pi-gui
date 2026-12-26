## Context

The lifecycle plugin gives each thread instructions from files in `plugins/lifecycle/prompts/`. Two places turn findings into backlog tasks:

- `prompts/out-of-scope.md` (leads and top-level threads in a project with a backlog). The card offers "File a backlog task" and "Start a new thread". Closing the card is the only way to skip.
- The Review section of `prompts/lead.md` says "For each NOTE, turn it into a backlog task and do not fix it here." `prompts/lead-backlog.md` repeats that NOTEs become tasks "without that card". `prompts/backlog.md` (all roles in a project with a backlog) says "review notes ... go to the project backlog".

The user wants to accept a finding and move on without a backlog task, in both places.

## Goals / Non-Goals

Goals:
- A third option "Accept, no backlog task" on the out-of-scope card in a project with a backlog.
- The lead shows that card once per review NOTE and acts on the pick.

Non-Goals:
- No change to `prompts/out-of-scope-no-backlog.md`.
- No change to how BLOCKING findings are handled.
- No code change.

## Decisions

### 1. New text of `prompts/out-of-scope.md`

Replace the whole file with this text. The first paragraph and the "File a backlog task" and "Start a new thread" lines are unchanged.

```markdown
# Out-of-scope findings

When you find a bug or a possible improvement that is outside the work you are doing, or a thread you started reports one, do not fix it here and do not drop it. Offer it to the user when you find it, with one card per finding.

- Call `ask_user`. Set `topic` to `out-of-scope`. In the context, say what you found, where, and why it is outside this work. Give the options "File a backlog task", "Start a new thread" and "Accept, no backlog task".
- On "File a backlog task", create it with `task_create`, with enough context to start it later and the task or pull request it came from. Tell the user its ID.
- On "Start a new thread", call `start_thread` with a short title and a prompt the new thread can work from without this thread: what you found, where (files, commands, errors), why it matters, and what is out of scope. Tell the user the new thread's title.
- On "Accept, no backlog task", or if the user closes the card, do nothing more for that finding.
- Do nothing before the user picks.
```

The old last line "Do neither before the user picks. If the user closes the card, ..." is split: the closed card joins the new option's line, as in `out-of-scope-no-backlog.md`.

### 2. Review NOTE line in `prompts/lead.md`

In the Review section, replace the line

`- For each NOTE, turn it into a backlog task and do not fix it here.`

with

`- For each NOTE, show the user one card as the Out-of-scope findings section says, and do not fix it here.`

`lead.md` is used with and without a backlog. The lead gets the matching out-of-scope file in both cases, so in a project without a backlog the NOTE card offers "Start a new thread" and "Not now". Today that line asks for a backlog task that such a project cannot hold, so this is no loss.

### 3. Out-of-scope line in `prompts/lead-backlog.md`

Replace the line

`- When you or a worker find an issue that is out of scope, offer it to the user as the Out-of-scope findings section says. Review NOTE findings become backlog tasks without that card, as the Review section says.`

with

`- When you or a worker find an issue that is out of scope, or the reviewer reports a NOTE, offer it to the user as the Out-of-scope findings section says.`

### 4. First paragraph of `prompts/backlog.md`

Replace the line

`Ideas, follow-ups, review notes and anything outside the current change go to the project backlog, never into the current change and never into a loose file.`

with

`Ideas, follow-ups, review notes and anything outside the current change never go into the current change and never into a loose file. The ones the user keeps go to the project backlog.`

### 5. Merge and Done summaries

No change. The `summary` line of `lead.md` already asks for "one line per backlog change", with examples such as `TASK-91 filed: <title>`, or "No backlog changes.". A NOTE the user accepts makes no backlog change, so it does not appear. No other prompt says every NOTE appears as a filed task.

### 6. No code change

`ask_user` takes its options from the caller. `lead_decisions` checks a `choice` against those options (`plugins/lifecycle/src/decisions.ts`, the `options.find` check). So a lead that decides out-of-scope cards itself can pick "Accept, no backlog task" with no code change.

### 7. Tests

Update two existing tests in `plugins/lifecycle/test/prompts.test.ts` to the scenarios:
- "only threads that talk to the user get the out-of-scope instructions": the new options text, the line `- Do nothing before the user picks.`, the new "Accept, no backlog task" line, and the no-backlog file must not contain "Accept, no backlog task".
- "the lead keeps the backlog in step with the task": replace the assertion that the Review section contains "turn it into a backlog task" with the new line and its absence; add the new `lead-backlog.md` line, the absence of "without that card", and the new `backlog.md` line.

## Spikes and assumptions

- Both `Verified by` commands run and pass on the current code after `pnpm install --frozen-lockfile` (`ok: ...`, exit 0). The runner exits 1 when no test of that name runs, so a renamed test cannot pass by accident.
- `grep` of `plugins/lifecycle/src/` finds no hard-coded out-of-scope option texts. `decisions.ts` validates a choice only against the card's own options.
- `grep` of `plugins/lifecycle/prompts/` finds the NOTE-to-backlog wording only in `lead.md`, `lead-backlog.md` and `backlog.md`. `reviewer.md`, `designer.md` and `workflow-lead.md` define NOTE but do not say where it goes.
- No main spec pins the `backlog.md` first paragraph.

## Risks / Trade-offs

- More cards in review: one per NOTE. The user chose one card per NOTE over one card for all NOTEs.
- A lead may still file a NOTE without a card if it follows old habits. The prompt tests only check the instruction text.

## Review bar

The checks prove the instruction text only: which options the out-of-scope files offer, what the lead's Review and backlog upkeep instructions say about NOTEs, and which threads get which file. They do not prove that a model follows the text, that the card renders the third option, or what the lead does after a pick. Those are accepted risks.
