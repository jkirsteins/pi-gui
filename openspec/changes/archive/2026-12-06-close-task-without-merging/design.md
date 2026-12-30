# Design

## Context

See proposal.md - Why. Relevant current state:

- `set_stage` (`plugins/lifecycle/extensions/lifecycle.ts`) moves forward one stage at a time (`transitionError` in `src/stages.ts`) and runs `scriptGate`; the gate into done is `merged()` in `src/gates.ts`, which reads `gh pr view --json state`.
- The archive offer (`src/archive-offer.ts`) and the task-done signal (`src/task-done.ts`) key only on `stage === "done"`. A closed task that lands on done gets both without changes there.
- The sidebar learns the stage only from the lead thread's title tag (`apps/desktop/src/features/threads/stage-title.ts`). `[Ready]` already sets a precedent: a title tag that is not a lifecycle stage but a variant of one.
- `threadIndicator` in `thread-groups.ts` puts "waiting" first. The archive card is a pending dialog, so a Done lead currently shows the orange waiting mark.

## Goals / Non-Goals

**Goals:**

- One move from any stage to Done for a dropped task, guarded by the user's explicit confirmation.
- A dropped task looks done but visibly negative, and behaves like Done otherwise.

**Non-Goals:**

- Closing the pull request or deleting the branch from `set_stage`. The lead runs `gh pr close` itself before.
- Changing the archive card text or the dock text ("Stage: Done" stays).
- Any other negative outcome than "closed".

## Decisions

1. **Outcome on done, not a new stage.** `set_stage` gets optional `outcome` ("closed") and `reason`. The state stores `outcome: "closed"`; a merged task has no outcome field. Alternative: an eighth stage "closed". Rejected because the archive offer, the stand-down signal and every `stage === "done"` check would need a second case.
2. **Skips the step rule only for this move.** With `outcome: "closed"` and `stage: "done"`, `transitionError` is not applied and `scriptGate` is replaced by a close gate: `gh pr view --json state` must report CLOSED, or fail with "no pull requests found" (branch never had one). OPEN, MERGED, or any other failure refuses. Then `ctx.ui.confirm("Close without merging: <task>", <reason + what happens>)`. The confirmation is the safeguard that keeps a lead from using this to escape a failing gate.
3. **Title tag `[Closed]`, badge text "Done".** The title (also shown in the thread header) says what happened; the sidebar badge says the stage, as the user asked for a red "Done". `ThreadStage` gains "Closed"; `StageBadge` maps it to the text "Done", class `session-row__stage--closed`, label "Stage: Done, closed without merging". `sessionName` takes the outcome and returns `[Closed] <task>` at done.
4. **Red from `--error`, mixed like the green pill.** Border `var(--error)`, text `color-mix(in srgb, var(--error) 40%, var(--text-strong))`. Spike (theme tokens, all presets, light and dark, against every opaque sidebar and surface token): worst contrast 5.83:1, better than the green pill's worst 4.80:1.
5. **No waiting mark on Done or Closed rows.** In `threadIndicator`, a row whose title stage is Done or Closed skips the "waiting" checks (own and nested) and falls through the rest of the order. Workers are stood down at done, so nested questions there are stale.
6. **Going back clears the outcome.** Any `set_stage` to a stage other than done deletes `outcome`. A later plain `stage: "done"` without outcome is the merged path with its normal gate.

## Risks / Trade-offs

- [The lead calls close to dodge a gate] -> the user must confirm in a card that shows the reason; the lead prompt forbids it.
- [`gh` wording for "no pull request" changes] -> any unrecognised failure refuses, so the failure mode is "cannot close", not "closed wrongly".
- [Header says `[Closed]` while the badge says "Done"] -> intentional; the tooltip spells out "Done, closed without merging".
