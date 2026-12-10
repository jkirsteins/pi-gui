## Why

At the end of a task the lifecycle plugin shows the user two cards. The merge card says "PR #21 is ready. Merge it?". The archive card says "Task done. Archive this thread?". Neither card says what the task was, so the user has to remember what is being merged or archived. The user wants each card to show the task's pull request, which the app already tracks, and a short recap written by the lead: what was achieved, the backlog task, and every backlog change. The user also wants the lead to keep the backlog in step with the work.

## What Changes

- `set_stage` gets a `summary` field: a short markdown recap written by the lead. The lead's text is trusted markdown, like `ask_user` context, and is not escaped.
  - A call that enters monitor or done from another stage must carry a summary that is not blank.
  - A summary is at most 800 characters after trimming.
  - A call that breaks these rules is refused, and the task state stays unchanged.
  - Any call that carries a summary stores it in `.pi/task/state.json` as `summary`, replacing the stored one.
  - Other calls behave as before. A same-stage call at monitor, or at done for a merged task, already runs no gate. A same-stage call at done with an outcome still needs a reason and runs the close gate, as today.
- The app pushes each thread's pull request list to the plugin over pi's extension event bus, as a new `pi-gui:pull-requests` event. The plugin and the app already use this bus for `pi-gui:archive-task`, `pi-gui:task-done` and `pi-gui:notifications-muted`.
  - The app's orchestration extension asks main for the list when the session starts and at the end of each run, waiting at most 2 seconds, and emits it with the thread's session id.
  - The plugin keeps the latest list for its own thread in memory.
- The card bodies:
  - The merge card is "PR #<n> is ready. Merge it?", then the body.
  - The archive card is "Task done. Archive this thread?", then the body.
  - The body is the task's pull request as a link `[#21](https://github.com/...)` (only `https://github.com/` addresses), then the stored summary.
  - A missing part is left out, and an empty body shows the heading alone, as before.
  - Building a card does not wait and makes no `gh` call. In plain pi, without the app, there is no pull request line.
- The merge readiness check reads the task state again after `gh` returns, so it does not overwrite a summary stored while it ran. If the task left monitor while `gh` ran, the check writes nothing, reports not ready, shows no merge card, and names the lead from the newer state.
- A lead in a project with a backlog gets backlog upkeep instructions from a new prompt file, `prompts/lead-backlog.md`. Other roles, and a lead in a project without a backlog, do not get them.
  - The lead sets the source backlog task to In Progress when the task leaves discuss.
  - It sets that task to Done with a final summary after the merge or a `completed` ending, and archives clear duplicates with a linking comment.
  - On a `closed` ending it acts on what the user already said, with no new question.
  - It files newly found out-of-scope issues only after the user agrees. Review NOTE findings still become backlog tasks as before.
- The lead's instructions say the card already shows the pull request. The summary holds what was achieved in one or two sentences, the backlog task, and the backlog changes or "No backlog changes.". The lead passes it when entering monitor and done, and updates it with another `set_stage` call if something changes.

The app already draws the lines after a card's first line as the card's scrollable markdown body, so the card itself needs no app change. The existing merge readiness check keeps using `gh`; moving it to the app's list is out of scope.

Out of scope: when the cards appear, the merge flow itself, other cards, and backlog changes made by anyone other than the lead.

## Capabilities

### New Capabilities

- `task-recap`: the `summary` field of `set_stage` and its storage, the pull request link and summary on the merge and archive cards, and the readiness check keeping newer task state.

### Modified Capabilities

- `task-stages`: the merge card's title can now carry the summary after its first line, so the merge card requirement names the first line instead of the whole title.
- `role-instructions`: a lead in a project with a backlog gets backlog upkeep instructions, and the lead's instructions cover the `summary`.
- `task-pull-requests`: the app pushes each thread's pull request list to its extensions.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: the `summary` schema and its checks in `set_stage`, the `pi-gui:pull-requests` listener, the merge and archive card titles, and adding `lead-backlog` to a lead's prompt.
- New `plugins/lifecycle/src/card-body.ts`: reads a push and builds a card body.
- `plugins/lifecycle/src/state.ts`: `summary` in `TaskState` and `readState`.
- `plugins/lifecycle/src/merge-ready.ts`: the state is read again after `gh`, and the result is dropped when the task is no longer in monitor.
- `plugins/lifecycle/prompts/lead.md`: `summary` guidance.
- New `plugins/lifecycle/prompts/lead-backlog.md`: backlog upkeep for a lead in a project with a backlog.
- App side: `apps/desktop/electron/orchestration/orchestration-runtime.ts` (the event and the pushes), `apps/desktop/electron/runtime/runtime-bridges.ts` (the runtime to main call), `apps/desktop/electron/main.ts` (the main bridge member) and `apps/desktop/electron/application/app-store.ts` (`pullRequestsForSession`).
- Tests in `plugins/lifecycle/test/`, a new `apps/desktop/tests/unit/pull-request-push.spec.ts`, a new test in `apps/desktop/tests/core/merge-card.spec.ts`, and the desktop e2e spec `apps/desktop/tests/core/task-done-stand-down.spec.ts`, whose scripted lead enters done and must pass a `summary`.
