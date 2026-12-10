## Why

At the end of a task the lifecycle plugin shows the user two cards. The merge card says "PR #21 is ready. Merge it?". The archive card says "Task done. Archive this thread?". Neither card says what the task was. The user has to remember what is being merged or archived. The user wants each card to carry a short recap: what the task achieved, which backlog task it implemented, and every backlog change made during the task. The user also wants the lead to keep the backlog in step with the work: source task status, duplicates, and newly found issues.

## What Changes

- `set_stage` gets a `summary` field: a short markdown recap written by the lead. It is required with stage `monitor` and stage `done` (merged, completed and closed). It is at most 800 characters after trimming. A missing, blank or too long summary, or a summary with another stage, is refused and the task state stays unchanged. A call at the current stage replaces the summary without running a gate.
- The task state stores the summary in `.pi/task/state.json` as `summary`.
- Both cards keep their first line as the heading. Below it, the plugin adds a recap body: a short list of facts it builds itself, then the lead's summary. The facts are the task name, the pull request (number, title and link, read with `gh`), the backlog task ID, the contract (the OpenSpec change name, or "Plan"), and on the archive card how the task ended (Merged, Completed or Closed). A fact the plugin cannot know is left out.
- The merge card reads the pull request title and link in the same `gh pr view` call that already checks merge readiness. The archive card calls `gh pr view` only for a merged task. If `gh` fails, the card is still shown, without the pull request line.
- The lead's instructions get a Backlog section. The lead sets the source backlog task to In Progress when the task leaves discuss. It sets it to Done with a final summary after the merge or a `completed` ending. On a `closed` ending it asks the user whether to keep the backlog task for later (back to To Do with a note) or drop it (note, then `task_archive`). It closes clear duplicates after the merge: a comment that links the carrying task, a note on the carrying task, then `task_archive`. It files newly found out-of-scope issues only after the user agrees. Review NOTE findings still become backlog tasks as before.
- The lead's instructions say what goes in `summary` at monitor and at done: what changed for the user, and every backlog change made or still to come.

No desktop app change is needed. The app already draws the lines after a card's first line as the card's scrollable markdown body, and the card keeps its first line as its name and notification text.

Out of scope: when the cards appear, the merge flow itself, other cards, and status changes on backlog tasks made by anyone other than the lead.

## Capabilities

### New Capabilities

- `task-recap`: the `summary` field of `set_stage` and its storage, the recap body the plugin builds, and the recap on the merge and archive cards.

### Modified Capabilities

- `task-stages`: the merge card's title is now a heading line followed by the recap body, so the existing merge card requirement names the first line instead of the whole title.
- `role-instructions`: the lead's instructions cover backlog upkeep and the `summary` it passes at monitor and done.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: `set_stage` schema and validation, `offerMerge`, the archive card handler.
- `plugins/lifecycle/src/state.ts`: `summary` in `TaskState` and `readState`.
- `plugins/lifecycle/src/merge-ready.ts`: `title` and `url` in the `gh pr view` fields and in `MergeReadiness`.
- New `plugins/lifecycle/src/recap.ts`: `recapBody` and `readPullRequest`.
- `plugins/lifecycle/prompts/lead.md`: new Backlog section and `summary` guidance.
- Tests in `plugins/lifecycle/test/`, and the desktop e2e spec `apps/desktop/tests/core/task-done-stand-down.spec.ts`, whose scripted lead calls `set_stage` with stage `done` and must now pass a `summary`.
