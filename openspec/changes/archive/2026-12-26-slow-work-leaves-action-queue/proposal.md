## Why

Main has one action queue for the whole app (`WindowOwner.actionQueue` in `apps/desktop/electron/windows/window-owner.ts`). Every window and some phone commands use it. Slow steps run inside it: stopping a run, git worktree work, and session and runtime reloads. So while an archive, fork, skill toggle, worktree removal or runtime reload runs, every other queued action waits, on the desktop and on the phone. Optimistic overlays look done, but main saves nothing until the slow action ends. TASK-281.8 fixed only thread selection. This is backlog task TASK-473.20, under epic TASK-473.

## What Changes

- A queued action can run a slow step outside the queue. The action frees the queue for the slow step, then queues again to finish.
- Slow steps for one project run one at a time, in request order. So two actions on one thread keep their order.
- Archive, fork, skill toggle, runtime reload and worktree removal run their slow parts as slow steps.
- A phone archive of a thread that is still archiving is refused at once with "The thread is archived".
- Test mode gets a hold for slow steps, so tests can hold a step inside its handler.

Not changing: what each action does, its answer, and the renderer.

## Capabilities

### New Capabilities

- `action-queue`: slow steps of queued actions run outside the app-wide action queue, in order per project.

### Modified Capabilities

None.

## Impact

- `apps/desktop/electron/windows/action-queue.ts`, `windows/window-owner.ts`: the queue lease and its pause and resume.
- New `apps/desktop/electron/application/slow-step.ts`: `outsideActionQueue`.
- `apps/desktop/electron/application/app-store.ts`, `workspace/app-store-workspace.ts`, `workspace/app-store-worktree.ts`: the slow actions use slow steps; the test hold.
- `apps/desktop/electron/remote/phone-commands.ts`, `main.ts`: phone refusal of an archiving thread; test hooks.
- Tests: `tests/unit/window-action-queue.spec.ts`, new `tests/core/slow-work-outside-queue.spec.ts`, `tests/core/remote-api.spec.ts`.
