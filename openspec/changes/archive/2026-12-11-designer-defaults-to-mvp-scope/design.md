## Context

The design gate has two parts. `designToBuild` in `plugins/lifecycle/src/gates.ts` is a script check: it validates the change and parses its scenarios with `parseChange`. `buildGatePrompt` in `plugins/lifecycle/src/gate-agent.ts` gives a fixed checklist and the change files to a fresh model. That model sees only the change files, not the conversation.

## Decisions

- **Size check in the script gate.** `designToBuild` already has the scenario list. The threshold is one exported constant, `SIZE_NOTE_THRESHOLD` in `gates.ts`, now 12. The repo's archived changes were written with no scope rules, so their sizes are inflated. 12 (their old median) replaces 20 (their old p90). The failure message and the gate tests read the constant. The designer prompt writes the number as text, and its test builds the expected line from the constant, so a change of the constant fails that test until the prompt matches. When the change holds more scenarios than the threshold and `design.md` has no line that is exactly `## Size`, the gate adds one failure. The failure says the change has N scenarios, more than the threshold, and asks for a `## Size` section in `design.md` that justifies one change or proposes epic slices as backlog subtasks. At or below the threshold nothing is checked. The section's text is not judged; the user reads it at approval.
- **Slices are vertical.** Proposed epic slices each ship something usable on their own, not one layer such as "backend first, then UI". This is designer guidance only; the gate does not judge it.
- **No other numeric limit.** The two new checklist items are judgement only.
- **Checklist wording.** Each item names what fails it, so the gate model can point at a file and line. The gate cannot see the conversation, so "beyond the stated intent" is judged against the proposal's `## Why`.
- **Prompt lines are exact.** `prompts.test.ts` checks the new lines with the existing `hasLines` helper, like the other prompt rules.
- **Epic path reuses what exists.** If the user picks an epic, the lead files a backlog parent task with the slices as subtasks and asks the user how to go on. It does not run the epic from this thread or move this task to done, because a done task gets the archive offer, and archiving it pauses the workflow it runs.

## Spikes

- **The two checklist items catch the right things.** In `/tmp/mvp-spike` I added both items to a copy of `CHECKLISTS.design` and sent the built prompt to `claude -p --model claude-sonnet-5-5`.
  - Clean change (one greeting requirement, scenarios "Named user" and "No name set"): `{"pass": true, "failures": []}`.
  - Bloated change (the same, plus "Another named user" with a different name, plus a "Greeting plugins" hook requirement): failed on item 6 at the duplicate scenario's line and on item 7 at the hook requirement's line, each with a correct reason.
- **The size check has its data.** `designToBuild` already computes `scenarios` from `parseChange(dir)` (`gates.ts` line 60), so the count needs no new parsing.
