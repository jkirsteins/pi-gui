# Proposal

## Why

The merge card shows only text. For visible work, the user must check out the branch, start a dev server or search the pull request before they can judge the result. This is backlog task TASK-305.14.

The user chose to use the inline images and the full-size viewer the app already has. A new evidence carousel would cost much more, for problems nobody has seen yet.

## What Changes

- Embedded images no longer count toward the 800 characters of the `set_stage` summary. All other text still counts, and longer text is still refused. The `summary` description of `set_stage` says so.
- The implementer takes screenshots of work with a visible result and reports them to the lead.
- The lead puts the screenshots in the summary, after its text. If a live preview runs and answers, its link follows. The merge card shows the summary as it is.
- Work with no visible result needs no screenshots.

Not changing: how the app draws cards and images, the pull request link on the card, and who approves a merge.

Left out, with what brings it back:

- A carousel component: thumbnails plus the viewer prove too weak.
- An "outdated" mark: an old screenshot misleads someone.
- An "unavailable" mark: dead preview links prove to be a problem.
- Screenshot rules for design approval and amendment cards: someone asks for mockups there.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-recap`: the summary limit does not count embedded images.
- `role-instructions`: the lead puts screenshots and a live preview link in the summary, and the implementer takes the screenshots.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: the limit check and the `summary` description.
- `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/implementer.md`: one line each.
- Tests in `plugins/lifecycle/test/`. Nothing under `apps/` changes.
