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

Setup: a pi extension called `ctx.modelRegistry.complete` with the real `buildGatePrompt` text, as `gateAgent` does. It took the model and effort from `roles.json`: `claude-bridge/claude-sonnet-5-6` at effort low. The code was the code of this branch after review fix round 2. Every case ran 10 times.

The first version of this spike, which the design approval saw, used `claude-opus-5-6` by mistake. The gate had moved to Sonnet on 2026-12-30. All cases were run again on the real gate. The results of the new items are the same.

| Case | Expected | Pass verdicts | Items that failed, with the number of runs |
| --- | --- | --- | --- |
| T1 real `thread-pause` crash scenario | fail | 0 of 10 | test description 10, item 4 in 10, item 1 in 4 |
| T2 real `ios-app` view decoding scenario | fail | 0 of 10 | test description 10 |
| T3 real `role-models` "Other results" scenario | fail | 0 of 10 | test description 10, item 4 in 10 |
| C1, C2, C3 concise versions of T1, T2, T3 | pass | 30 of 30 | none |
| L1 upload limits: 25 MB, status 413, 24 hours, a dropped connection | pass | 10 of 10 | none |
| P1 account deletion: four AND lines that extend one outcome, an exact message, a race | pass | 10 of 10 | none |
| U1 only fault: unrelated cases joined with AND | fail | 0 of 10 | test description 10, item 7 in 3 |
| I1 only fault: assertions on internal calls | fail | 0 of 10 | test description 10 |
| O1 old test-like scenarios carried along, one concise new one | pass | 8 of 10 | item 1 in 2 |
| O2 like O1, with one old test-like scenario reworded | fail | 0 of 10 | test description 10, item 1 in 6 |
| N1 a new test-like scenario next to an old one | fail | 0 of 10 | test description 10, item 1 in 6 |
| B1 bug fix with a regression scenario and no amended rule | fail | 0 of 10 | both new items 10 |
| B2 the same bug fix with an amended rule | pass | 10 of 10 | none |
| A1 amendment like B1 | fail | 0 of 10 | both new items 10 |
| A2 amendment like B2 | pass | 10 of 10 | none |
| A3 amendment that adds the T1 scenario | fail | 0 of 10 | test description 10 |
| This whole change at the design check | pass | 10 of 10 | none |
| The amendment of review fix round 2 | pass | 40 of 40 | none |

- The two new items gave no wrong verdict in any run.
- O1 failed twice on item 1, which this change does not touch. That item judges every scenario of a change, also old text. The trial's review bar left out rendering that the old scenario asserts.
- Limit of the result: B1 and A1 fail both new items. No case fails the regression item alone.

The list was then removed, and the items said "the scenarios that this change adds or rewords" instead. Each case ran 10 times:

| Case without the list | What the test description item should do | What it did |
| --- | --- | --- |
| O1 | pass | passed 10 of 10 |
| O2 | fail | passed 10 of 10: it missed the reworded scenario every time |
| N1 | fail only the new scenario | also failed the old scenario in 9 of 10 |
