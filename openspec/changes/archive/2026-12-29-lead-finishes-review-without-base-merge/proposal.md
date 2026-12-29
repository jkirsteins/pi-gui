## Why

When the review of a task was over, a lead sometimes told the implementer to merge the base branch in and run checks again before the archive. The merge queue merges the base again when the task reaches its head, so that work is done twice, and the merge changes the code, so the Merge gate runs every scenario check once more. On 2026-12-29 this cost one task (PR #304) 12 minutes of local checks plus a full gate run.

What the data shows:

- **It is rare.** Of 90 end-of-review messages that leads sent in the 5 days before, 2 asked for the base merge. Both came from threads whose worktree was behind the base at the start of build, so "merge the base" was an early step of the same task.
- **It needs the real context to show.** In 5 invented scenes the lead never asked for the merge: 0 of 70 trials on its own model and on Opus 5.5. A replay of the real thread up to the message that led to the lapse reproduced it: 8 of 48 runs on Opus 5.5, the model that thread was running on, and 0 of 12 on Opus 5.6, the lead's set model.
- **The rule stood too far away.** "Do not have the base merged in" was only in the Merge section. The Review section, which the lead follows at that moment, did not say it, and rule 7 of the always-on rules said "Bring a branch up to date by merging its base branch into it".

The user asked for this change directly on 2026-12-29; no backlog task is linked.

## What Changes

- **The Review section says what not to ask for.** The line that tells the lead to have the change archived and the pull request marked ready now says: ask for nothing else, no base merge (also when the base moved, the pull request conflicts, or the base was merged earlier in the task), and no new run of the checks.
- **Rule 7 no longer reads as a standing order.** It says a branch takes in its base only by a merge, and once the pull request is open only when the merge queue asks.

With both changes the same replay gave 0 lapses in 48 runs on Opus 5.5 and 0 in 12 on Opus 5.6. The replay uses a private thread transcript and is not in the repository.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: the requirement "The lead marks the pull request ready only after review" gains the limit on what the lead asks for.

## Impact

- `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/always.md`.
- `plugins/lifecycle/test/prompts.test.ts`: one new test.
- `plugins/lifecycle/test/live/review-finish.live.mjs` with `review-finish/tools.ts`: a new live check. It passed before this change too, so it guards against a regression and is not the proof of the fix.
