## Context

The lifecycle plugin names the lead thread `[Stage] <task>` and the desktop sidebar turns that tag into a badge. Today a task at done has either no outcome (title `[Done]`, green) or `outcome: "closed"` (title `[Closed]`, red badge reading "Done"). Closing shows a `ctx.ui.confirm` card before anything moves, and then the archive card (`plugins/lifecycle/src/archive-offer.ts`) asks again.

## Goals / Non-Goals

**Goals:** three endings with three titles and badges; no confirm card; switching between endings; legible purple badge in every theme.

**Non-Goals:** changing the archive card; migrating old threads; other badge colours.

## Decisions

### Outcome values and titles

`TaskState.outcome` becomes `"closed" | "completed"`. `readState` keeps either value and drops any other. `sessionName` at done: no outcome -> `[Merged]`, `completed` -> `[Done]`, `closed` -> `[Closed]`. The stage itself stays `done`; only the title differs. Old merged threads keep their `[Done]` titles until the lead renames them; that is accepted.

### One code path for both outcomes, no card

In `set_stage`, the outcome branch accepts `"closed"` or `"completed"`, requires a non-blank `reason`, requires stage done, and runs the existing `closable` gate. The `ctx.ui.confirm` call and the "did not confirm" reply are removed. The `reason` is echoed in the tool reply so it stays in the transcript. Unknown outcomes are refused with a reply naming both values.

### Switching endings

- Outcome -> other outcome (for example closed -> completed): the task is already at done. The outcome branch already skips the stage-order check; it runs `closable` again (still true: no open or merged PR) and writes the new outcome. `signalsTaskDone(from: done, to: done)` is false, so the task-done signal is not sent again and no stand-down runs twice.
- Outcome -> merged (no outcome): today `reopensAsMerged` only fires for `current.outcome === "closed"`. It is generalised to any stored outcome, so the merged gate runs. If the PR is not merged, the call is refused and the outcome stays. If it is, the outcome is removed and the title becomes `[Merged]`. No second signal, same reason as above.
- Merged -> outcome: `closable` refuses a merged PR with the existing hint, so a merged task cannot be relabelled as completed or closed.
- Done with any ending -> earlier stage: unchanged, the outcome is cleared.

### Sidebar

`stage-title.ts` adds `Merged` to its tag list. `StageBadge` shows the stage text as is ("Closed" now reads "Closed") with label `Stage: <stage>` for every stage, so the special-case strings go away. `threadIndicator` treats `Done`, `Merged` and `Closed` as finished.

### Purple token lives in the theme engine

Status colours (`--success`, `--error`, `--warning`) are produced per preset by `deriveThemeTokens` in `apps/desktop/contracts/theme.ts`; `tokens.css` only mixes them. The brief suggested `tokens.css`, but a fixed purple there would not pass through the contrast fitting the other status colours get, and the badge tests compare against `themeTokensFor`. So `--merged` is added in `deriveThemeTokens`: base `#8250df` in light and `#a371f7` in dark, passed through the same `deepenForContrast(color, ink, surface, 3)` as the other status colours. The badge rule mirrors done and closed: border `var(--merged)`, text `color-mix(in srgb, var(--merged) 40%, var(--text-strong))`.

Alternative considered: deriving purple from the preset seeds. No preset seeds a purple, so a fixed base is the only option without editing every preset.

## Spikes

Run in `/tmp/spike-merged/spike.ts` with Node 26 type stripping, importing the real `apps/desktop/contracts/theme.ts`, for every preset in light and dark:

| Check                                                                                                                          | Result                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Badge text (`--merged` 40% + `--text-strong` 60%) contrast against `--sidebar` (unselected row) and `--surface` (selected row) | worst 5.33:1 (tokyo-night light, sidebar); all others higher. Needs 4.5. Pass.                          |
| Hue of `--merged` after contrast fitting                                                                                       | 261 to 262 degrees in every preset (success is 57 to 144, error 343 to 6). Clearly purple and distinct. |
| Contrast of `--merged` against `--main`                                                                                        | 3.48 to 5.64; the fitting keeps it at 3 or more.                                                        |

Code reading (no spike needed): `signalsTaskDone` returns true only when `from !== "done"`, so switching endings at done never re-sends the signal; `shouldOfferArchive` keys on `stage === "done"` only, so completed tasks are offered the archive with no code change.

## Risks / Trade-offs

- The lead can now drop a task with no user confirmation -> the prompt limits `closed` to tasks the user dropped or whose proof of concept failed, and forbids it to get past a failing gate; the user can reopen by talking in the thread.
- Old merged tasks titled `[Done]` look like completed ones -> accepted by the user.
