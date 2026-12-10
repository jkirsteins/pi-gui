## Why

At the end of a task the lifecycle plugin shows the user two cards. The merge card says "PR #21 is ready. Merge it?". The archive card says "Task done. Archive this thread?". Neither card says what the task was. The user has to remember what is being merged or archived. The user wants each card to carry a short recap: what the task achieved, which backlog task it implemented, and every backlog change made during the task. The user also wants the lead to keep the backlog in step with the work: source task status, duplicates, and newly found issues.

## What Changes

- `set_stage` gets a `summary` field: a short markdown recap written by the lead. It is required with stage `monitor` and stage `done` (merged, completed and closed). It is at most 800 characters after trimming. A missing, blank or too long summary, or a summary with another stage, is refused without running a gate, and the task state stays unchanged. A call at the current stage that keeps the ending replaces the summary without running a gate and without a reason. At done, that means the same outcome again, or no outcome for a merged task.
- The task state stores the summary in `.pi/task/state.json` as `summary`. The monitor stage's merge readiness check keeps a summary that is stored while it runs. If the task leaves monitor while the check waits for `gh`, the check writes nothing, reports not ready and shows no merge card.
- When `set_stage` moves a task to done after a merge, it stores the pull request's number, title and link in the task state as `pullRequest`. The merged gate reads them in the `gh pr view` call it already makes. Ending as completed or closed removes a stored pull request.
- Both cards keep their first line as the heading. Below it, the plugin adds a recap body: a short list of facts it builds itself, then the lead's summary. The facts are the task name, the pull request (its number and title as the text of a link to it), the backlog task ID, the contract (the OpenSpec change name, or "Plan"), and on the archive card how the task ended (Merged, Completed or Closed). A fact the plugin cannot know is left out. Markdown in a fact value shows as literal text. A pull request link is kept only when it starts with `https://` and has no space, parenthesis, angle bracket or backslash. Without a link, the line shows only the number.
- The merge card reads the pull request title and link in the same `gh pr view` call that already checks merge readiness.
- The archive card makes no `gh` call. It shows the pull request stored in the task state. A completed or closed task has none, so its card has no pull request line.
- A lead in a project with a backlog gets backlog upkeep instructions from a new prompt file, `prompts/lead-backlog.md`. Other roles, and a lead in a project without a backlog, do not get them. The lead sets the source backlog task to In Progress when the task leaves discuss. It sets it to Done with a final summary after the merge or a `completed` ending. On a `closed` ending it acts on what the user already said, with no new question: if the user said the work is not wanted, a note and then `task_archive`; otherwise back to To Do with a note. It closes clear duplicates after the merge: a comment that links the carrying task, a note on the carrying task, then `task_archive`. It files newly found out-of-scope issues only after the user agrees, asking when it finds them. Review NOTE findings still become backlog tasks as before.
- The lead's instructions say what goes in `summary` at monitor and at done: what changed for the user, and every backlog change made or still to come.

No desktop app change is needed. The app already draws the lines after a card's first line as the card's scrollable markdown body, and the card keeps its first line as its name and notification text.

Out of scope: when the cards appear, the merge flow itself, other cards, and status changes on backlog tasks made by anyone other than the lead.

## Capabilities

### New Capabilities

- `task-recap`: the `summary` field of `set_stage` and its storage, the recap body the plugin builds, and the recap on the merge and archive cards.

### Modified Capabilities

- `task-stages`: the merge card's title is now a heading line followed by the recap body, so the existing merge card requirement names the first line instead of the whole title. A call at done that repeats the stored outcome only refreshes the summary, so the refusals for ending without merging do not apply to it.
- `role-instructions`: a lead in a project with a backlog gets backlog upkeep instructions, and the lead's instructions cover the `summary` it passes at monitor and done.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: `set_stage` schema and validation, the stored pull request, `offerMerge`, the archive card handler, and adding `lead-backlog` to a lead's prompt.
- `plugins/lifecycle/src/state.ts`: `summary` and `pullRequest` in `TaskState` and `readState`.
- `plugins/lifecycle/src/merge-ready.ts`: `title` and `url` in the `gh pr view` fields and in `MergeReadiness`. The state is read again before it is written, and the result is dropped when the task is no longer in monitor.
- `plugins/lifecycle/src/gates.ts`: the merged gate also reads the pull request's number, title and link.
- New `plugins/lifecycle/src/recap.ts`: `recapBody`, `readPullRequest` and `toPullRequest`.
- `plugins/lifecycle/prompts/lead.md`: `summary` guidance.
- New `plugins/lifecycle/prompts/lead-backlog.md`: backlog upkeep for a lead in a project with a backlog.
- Tests in `plugins/lifecycle/test/`, and the desktop e2e spec `apps/desktop/tests/core/task-done-stand-down.spec.ts`, whose scripted lead calls `set_stage` with stage `done` and must now pass a `summary`.
