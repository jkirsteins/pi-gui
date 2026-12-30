## Why

Three leftovers of 2026-12-30, each with a known cause. The user asked for all three directly on that day; no backlog task is linked.

- **A removed worktree showed as a project.** 44 task worktrees were removed with git, outside pi-gui, while the app ran. Each showed as a project in the phone's New thread list until the next launch. pi-gui ties a removed worktree's saved entry to its project in two places only: in its own remove function, and once at launch.
- **A scratch folder with an Electron app was not deleted.** Electron's own file calls treat an `.asar` file as a folder and cannot delete it. 19 scratch folders of removed tasks were left, each with at least `default_app.asar`, one with 0.4 GB.
- **An epic with a subtask that ended without a merge was never told that nothing was left to run.** The message of the change `epic-thread-finishes` fires only when every subtask is merged or skipped. In the epic TASK-423 two subtasks had ended without a merge, because the user had put them off. When the last running subtask merged, the workflow thread got no message and sat in Discuss for three and a half hours, until the user wrote "Stuck?". The lead then asked whether the two subtasks should run now, and the user chose to run them.

## What Changes

- **pi-gui ties an unlisted worktree entry to its project at every state refresh.** An entry counts when its folder is under the app's worktree folder, git does not list it, and it names no project. The step is the one the launch runs. It reads no file while every entry is listed or tied.
- **The scratch delete uses the file module Electron left alone** (`original-fs`), so `.asar` files are deleted like any file.
- **The "no subtask is left to run" message is also sent when subtasks ended without a merge.** It then names them, and tells the thread to find out whether their work is still wanted and to ask the user about a subtask the user put off. Such a message waits one pass and for an idle thread, so it does not cross the turn that answers the subtask's own ending message.
- **The finishing instructions say the same** about a subtask that ended without a merge.

## Evidence for the wording

A first wording said to skip a subtask "when the epic does not need its work or the user put it off". In a live check the lead then skipped a subtask that the user had put off as an extra, and ended the epic, in 2 of 2 runs (the run was stopped there). In the real thread the user, once asked, chose to run the put-off subtasks. So the message must make the lead ask. With the wording of this change:

- A replay of the real TASK-423 thread, cut after the last merge and given the new message (Opus 5.5, the model that thread ran on): the lead asked the user what should happen to the two put-off subtasks in 5 of 5 runs, and ended nothing.
- Live scenes on Opus 5.6: a put-off subtask is put to the user (5 of 5), a subtask dropped for good is skipped and the epic ends (5 of 5), a subtask the goal needs keeps the thread open (5 of 5). The five scenes of `epic-thread-finishes` still pass (15 of 15).

The replay uses a private transcript and is not in the repository.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `worktree-removal`: two new requirements.
- `epic-workflow`: two changed requirements.

## Impact

- `apps/desktop/electron/workspace/app-store-worktree.ts`, `app-store-workspace.ts`, `application/app-store.ts`; `platform/worktrees/worktree-manager.ts`; `workflows/app-store-workflows.ts`, `workflow-agent-prompt.ts`.
- The live check `plugins/lifecycle/test/live/epic-finish.live.mjs` gets three scenes.
- Not in scope: a worktree entry whose project is not in the app, or whose folder still exists, stays as it is today.
