## Context

The lifecycle plugin gives each thread instructions from files in `plugins/lifecycle/prompts/`. Two places turn findings into backlog tasks:

- `prompts/out-of-scope.md` (leads and top-level threads in a project with a backlog). The card offers "File a backlog task" and "Start a new thread". Closing the card is the only way to skip.
- The Review section of `prompts/lead.md` says "For each NOTE, turn it into a backlog task and do not fix it here." `prompts/lead-backlog.md` repeats that NOTEs become tasks "without that card". `prompts/backlog.md` (all roles in a project with a backlog) says "review notes ... go to the project backlog".

The user wants to accept a finding and move on without a backlog task, in both places. In a second round the user also wants a fourth option, "Fix it in current scope", in this same pull request.

## Goals / Non-Goals

Goals:
- A third option "Accept, no backlog task" on the out-of-scope card in a project with a backlog.
- The lead shows that card once per review NOTE and acts on the pick.
- A fourth option "Fix it in current scope" on the same card. The finding then joins the task through the contract: the user approves the changed contract before anything is built.

Non-Goals:
- In `prompts/out-of-scope-no-backlog.md`, only the new "Fix it in current scope" option (Decision 9).
- No change to how BLOCKING findings are handled.
- No code change.

## Decisions

### 1. New text of `prompts/out-of-scope.md`

Replace the whole file with this text. The "File a backlog task" and "Start a new thread" lines are unchanged. The first paragraph now says "do not fix it before the user picks" instead of "do not fix it here", because one option fixes it.

```markdown
# Out-of-scope findings

When you find a bug or a possible improvement that is outside the work you are doing, or a thread you started reports one, do not fix it before the user picks and do not drop it. Offer it to the user when you find it, with one card per finding.

- Call `ask_user`. Set `topic` to `out-of-scope`. In the context, say what you found, where, and why it is outside this work. Give the options "File a backlog task", "Start a new thread", "Accept, no backlog task" and "Fix it in current scope".
- On "File a backlog task", create it with `task_create`, with enough context to start it later and the task or pull request it came from. Tell the user its ID.
- On "Start a new thread", call `start_thread` with a short title and a prompt the new thread can work from without this thread: what you found, where (files, commands, errors), why it matters, and what is out of scope. Tell the user the new thread's title.
- On "Accept, no backlog task", or if the user closes the card, do nothing more for that finding.
- On "Fix it in current scope", if you lead a task, follow the Findings in scope section. Otherwise make it part of the work you are doing.
- Do nothing before the user picks.
```

The card now has 4 options. `ask_user` allows at most 4 (`maxItems: 4` in `plugins/lifecycle/extensions/lifecycle.ts`), so this card is at its limit.

"Otherwise make it part of the work you are doing" covers threads with no parent outside a task. Their own rules still hold: a thread in the primary checkout (`prompts/passive.md`) still changes no code and tells the user to start a worktree thread.

The old last line "Do neither before the user picks. If the user closes the card, ..." is split: the closed card joins the new option's line, as in `out-of-scope-no-backlog.md`.

### 2. Review NOTE line in `prompts/lead.md`

In the Review section, replace the line

`- For each NOTE, turn it into a backlog task and do not fix it here.`

with

`- For each NOTE, show the user one card as the Out-of-scope findings section says. Fix a NOTE only after the user picks "Fix it in current scope".`

The lead shows the NOTE cards before it sends the BLOCKING lines to the designer, so a NOTE picked for the current scope goes back to design together with that fix round's BLOCKING lines (Decision 7).

`lead.md` is used with and without a backlog. The lead gets the matching out-of-scope file in both cases, so in a project without a backlog the NOTE card offers "Start a new thread", "Fix it in current scope" and "Not now". Today that line asks for a backlog task that such a project cannot hold, so this is no loss.

### 3. Out-of-scope line in `prompts/lead-backlog.md`

Replace the line

`- When you or a worker find an issue that is out of scope, offer it to the user as the Out-of-scope findings section says. Review NOTE findings become backlog tasks without that card, as the Review section says.`

with

`- When you or a worker find an issue that is out of scope, or the reviewer reports a NOTE, offer it to the user as the Out-of-scope findings section says.`

### 4. First paragraph of `prompts/backlog.md`

Replace the line

`Ideas, follow-ups, review notes and anything outside the current change go to the project backlog, never into the current change and never into a loose file.`

with

`Ideas, follow-ups, review notes and anything outside the current change never go into a loose file. They go into the current change only when the user picks "Fix it in current scope". The ones the user keeps for later go to the project backlog.`

### 5. Merge and Done summaries

No change. The `summary` line of `lead.md` already asks for "one line per backlog change", with examples such as `TASK-91 filed: <title>`, or "No backlog changes.". A NOTE the user accepts makes no backlog change, so it does not appear. No other prompt says every NOTE appears as a filed task.

### 6. No code change

`ask_user` takes its options from the caller. `lead_decisions` checks a `choice` against those options (`plugins/lifecycle/src/decisions.ts`, the `options.find` check). So a lead that decides out-of-scope cards itself can pick "Accept, no backlog task" with no code change.

### 7. New `## Findings in scope` section in `prompts/lead.md`

Add this section after the Review section and before the Merge section:

```markdown
## Findings in scope

When the user picks "Fix it in current scope" on an out-of-scope card, the finding joins this task. Nothing is built outside the approved contract.

- In discuss, add the finding to your understanding summary and to the designer's brief.
- In design, send the finding to the designer with `send_message_to_thread`. The user approves it with the rest of the contract.
- In build, pr, review and monitor (Merge), call `set_stage` with `stage: "design"` and a `reason` that names the finding, then send it to the designer, in review together with the BLOCKING lines of the current fix round. The user approves the changed contract on the next approval card, before anything is built.
- If the change is already archived, tell the designer to restore it. If the pull request is already ready, tell the implementer to turn it back into a draft with `gh pr ready --undo`, because the review gate needs a draft.
```

Why each stage works:
- Going back a stage is always allowed (`transitionError` in `plugins/lifecycle/src/stages.ts`). After approval it needs a `reason`, which the user sees on the next approval card. The Build section already uses this for a spec change after approval.
- Review also goes back to design, not through `amend_contract`. `amend_contract` runs the checks of changed scenarios, so the code must be built before the user sees the change. A picked finding can be new scope, so the user must approve it first (review fix round 1, finding 1).
- In review the change can already be archived (the last commit before monitor), and in monitor it always is. The design-to-build gate needs `openspec/changes/<name>/` (`designToBuild` in `src/gates.ts`). So the designer restores it first (Decision 8). The review gate needs a draft (`src/gates.ts`), so a ready pull request goes back to draft (review fix round 1, finding 2).

### 8. New line in the general part of `prompts/designer.md`

Add this line right after the line that starts with "- After a switch to Spec,":

`` - If design is reopened after the change was archived, restore it first: move `openspec/changes/archive/<date>-<name>/` back to `openspec/changes/<name>/`, and reset each main spec under `openspec/specs/` that the archive changed to its text on the base branch (`git show origin/<base>:<path>`), and delete each main spec the archive created that the base branch does not have. The final archive then applies the change once. ``

This is the restore this change itself went through in its second round. The reset matters: the archive already merged the deltas into the main specs, and the final archive merges them again. A main spec the archive created has no text on the base branch (`git show` exits 128), so it is deleted instead. Spike (review fix round 2): in a scratch repo, archiving a change that adds a new capability, moving it back, deleting the created spec, renaming its requirement and archiving again exits 0 and leaves only the new requirement.

### 9. "Fix it in current scope" on the no-backlog card

The user decided that `prompts/out-of-scope-no-backlog.md` gets the option too. Replace the whole file with this text. The "Start a new thread" and "Not now" lines are unchanged. The first paragraph changes as in Decision 1.

```markdown
# Out-of-scope findings

When you find a bug or a possible improvement that is outside the work you are doing, or a thread you started reports one, do not fix it before the user picks and do not drop it. Offer it to the user when you find it, with one card per finding.

- Call `ask_user`. Set `topic` to `out-of-scope`. In the context, say what you found, where, and why it is outside this work. Give the options "Start a new thread", "Fix it in current scope" and "Not now".
- On "Start a new thread", call `start_thread` with a short title and a prompt the new thread can work from without this thread: what you found, where (files, commands, errors), why it matters, and what is out of scope. Tell the user the new thread's title.
- On "Fix it in current scope", if you lead a task, follow the Findings in scope section. Otherwise make it part of the work you are doing.
- On "Not now", or if the user closes the card, do nothing more for that finding.
```

The Findings in scope section (Decision 7) and the Review NOTE line (Decision 2) name no backlog, so they read the same in a project without one. A lead there gets `lead.md` and this file, so the NOTE card offers this option too.

### 10. Tests

Update two existing tests in `plugins/lifecycle/test/prompts.test.ts` to the scenarios:
- "only threads that talk to the user get the out-of-scope instructions": the new options text, the line `- Do nothing before the user picks.`, the new "Accept, no backlog task" line, the new "Fix it in current scope" line, and for the no-backlog file the options "Start a new thread", "Fix it in current scope" and "Not now", the same "Fix it in current scope" line, and no "File a backlog task" or "Accept, no backlog task".
- "the lead keeps the backlog in step with the task": use the Review NOTE line of Decision 2; replace the assertion that the Review section contains "turn it into a backlog task" with the new line and its absence; add the new `lead-backlog.md` line, the absence of "without that card", and the new `backlog.md` line.

- New test "the lead brings a finding picked for the current scope into the contract": use the existing `section` and `hasLines` helpers to check the lines of Decision 7 in the `Findings in scope` section of `lead.md`, that the section does not contain `amend_contract`, the line of Decision 8 in `designer.md`, and that `designer.md` does not contain "A finding the user picked for the current scope".

## Spikes and assumptions

- Both `Verified by` commands run and pass on the current code after `pnpm install --frozen-lockfile` (`ok: ...`, exit 0). The runner exits 1 when no test of that name runs, so a renamed test cannot pass by accident.
- `grep` of `plugins/lifecycle/src/` finds no hard-coded out-of-scope option texts. `decisions.ts` validates a choice only against the card's own options.
- `grep` of `plugins/lifecycle/prompts/` finds the NOTE-to-backlog wording only in `lead.md`, `lead-backlog.md` and `backlog.md`. `reviewer.md`, `designer.md` and `workflow-lead.md` define NOTE but do not say where it goes.
- No main spec pins the `backlog.md` first paragraph.
- Round 2: `ask_user` has `maxItems: 4`, so 4 options fit. `transitionError` in `src/stages.ts` allows any step back. `amend_contract` refuses outside review. `grep` of the prompts finds no other text that says NOTEs are never fixed, apart from the lead's Review line (Decision 2).
- Round 2: the change was archived in the branch. It was moved back to `openspec/changes/accept-finding-without-backlog/`, and `openspec/specs/role-instructions/spec.md` was reset to its `origin/jk` text (the only difference was this change). So the final `openspec archive` applies the deltas once.

## Risks / Trade-offs

- More cards in review: one per NOTE. The user chose one card per NOTE over one card for all NOTEs.
- A lead may still file a NOTE without a card if it follows old habits. The prompt tests only check the instruction text.

## Review bar

The checks prove the instruction text only: which options the out-of-scope files offer, what the lead's Review, Findings in scope and backlog upkeep instructions say, what the designer's instructions say about restoring an archived change, and which threads get which file. They do not prove that a model follows the text, that the card renders the third option, or what the lead does after a pick. Those are accepted risks.
