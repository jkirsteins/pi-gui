## Review bar

The checks prove logic and text:

- the designer's instructions hold the nine rules and the kept points;
- both checklists hold the new items, word for word as the spike tested them;
- the design check gets the list of new and reworded scenarios, and an unchanged scenario is not in it;
- a failed amendment check shows no card, runs no check and changes no state.

They leave out, as accepted risks:

- How the gate model judges a scenario. The spike below tested this with the real model. No automated check repeats it, because each run costs model tokens and can vary.
- Whether a designer follows the rules. The independent check is the guard for that.

## Context

`set_stage` with stage build sends every `.md` file of the change to the gate model with the `design` checklist (`gateAgent` and `readTree` in `extensions/lifecycle.ts`). It does not send the main specs. A MODIFIED requirement repeats all its scenarios, so the model cannot tell old text from new. The amendment check already gets the marks "Added" and "Changed" in `changes.md`.

## Decisions

### A computed list tells new scenarios from old ones

Plain code compares the scenarios of the change with the scenarios of the main specs. It puts the new and reworded ones in one more input file, `new-scenarios.md`. The new checklist items judge only the scenarios in that list.

- A scenario counts as old when any main spec holds a scenario with the same name and the same text. Whitespace is ignored. This also covers a requirement that was renamed or moved to another capability.
- A reworded scenario counts as new as a whole. A designer who touches a test-like scenario rewrites it.
- A check is not scenario text. The comparison leaves out the check that `specOutline` adds as the last line of a mapped scenario, and the old `Verified by` line that main specs can still hold. It recognises the old line by its label. It keeps every other line, because a pattern for "a label and a command" also hides real steps.
- Scenarios of removed requirements are not listed.
- `specOutline` already parses both the main specs and the change, so no new parser is needed.

Rejected: sending the main specs of each capability in the change. For recent archived changes that adds up to about 800 KB to one prompt, and the model must then compare the texts itself.

Rejected: no list. The spike shows that the check then fails old text and misses reworded text (N1 and O2 without the list).

### Two checklist items, shared by both checks

One function in `src/gate-agent.ts` makes the two items for the `design` and the `amendment` checklist, so the texts cannot drift. The first item covers test descriptions. The second covers a regression scenario in place of an amended rule. Both ask for the scenario's name in the reason, because the verdict format has no field for it.

### The rules replace the minimum contract line

The nine rules go into `prompts/designer.md` as one list in place of the "Write the minimum viable contract" line. The points of that line that the rules do not cover stay: merge scenarios that check the same behaviour, add none for covered behaviour or for a guard nobody asked for, and give each behaviour one test.

## Spike: the new checklists on the real gate model

Setup: a scratch copy of `plugins/lifecycle/src` with the exact item texts and the function of `tasks.md`. A pi extension called `ctx.modelRegistry.complete` with the real `buildGatePrompt` text, as `gateAgent` does. The model was the gate's `claude-bridge/claude-opus-5-6` at effort medium. Every case ran 5 times with the final texts.

| Case | Expected | Pass verdicts | Items that failed |
| --- | --- | --- | --- |
| T1 real `thread-pause` crash scenario | fail | 0 of 5 | test description 5, and item 4 (a gap in the trial proposal) |
| T2 real `ios-app` view decoding scenario | fail | 0 of 5 | test description 5 |
| T3 real `role-models` "Other results" scenario | fail | 0 of 5 | test description 5, and item 4 (a gap in the trial proposal) |
| C1, C2, C3 concise versions of T1, T2, T3 | pass | 15 of 15 | none |
| L1 upload limits: 25 MB, status 413, 24 hours, a dropped connection | pass | 5 of 5 | none |
| P1 account deletion: four AND lines that extend one outcome, an exact message, a race | pass | 5 of 5 | none |
| U1 only fault: unrelated cases joined with AND | fail | 0 of 5 | test description 5 |
| I1 only fault: assertions on internal calls | fail | 0 of 5 | test description 5 |
| O1 old test-like scenarios carried along, one concise new one | pass | 5 of 5 | none |
| O2 like O1, with one old test-like scenario reworded | fail | 0 of 5 | test description 5, item 7 once |
| N1 a new test-like scenario next to an old one | fail | 0 of 5 | test description 5, only for the new scenario |
| B1 bug fix with a regression scenario and no amended rule | fail | 0 of 5 | both new items 5 |
| B2 the same bug fix with an amended rule | pass | 5 of 5 | none |
| A1 amendment like B1 | fail | 0 of 5 | both new items 5 |
| A2 amendment like B2 | pass | 5 of 5 | none |
| A3 amendment that adds the T1 scenario | fail | 0 of 5 | test description 5 |

- There was no wrong verdict in 90 runs. Every failure of a new item names the scenario.
- T1 and T3 also fail item 4. The new item failed in every one of those runs too, so the result does not rest on item 4.
- The final text of this change was also run as a case. It passed 5 of 5.
- Limit of the result: B1 and A1 fail both new items. No case fails the regression item alone.

The list was then removed, and the items said "the scenarios that this change adds or rewords" instead:

| Case without the list | Expected | Pass verdicts | Result |
| --- | --- | --- | --- |
| O1 | pass | 5 of 5 | right |
| O2 | fail | 5 of 5 | wrong: the reworded scenario is missed every time |
| N1 | fail | 0 of 5 | wrong reason: the old scenario is also reported every time |
