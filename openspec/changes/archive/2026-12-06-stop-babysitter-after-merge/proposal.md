## Why

After PR #11 was merged, its PR Babysitter kept running, pushed to the already merged branch, and left a 10-minute wake-up that no agent could turn off; only the user could delete it from the Scheduled view. The same happened again after PR #15. Every step that should have stopped it depended on an agent reading a message and calling the right tool, and each step failed. TASK-87 (subtasks 87.1 to 87.4).

## What Changes

- Scheduled tasks: an agent can pause or complete a scheduled task whose thread is archived or missing. `update_scheduled_task` with `session_id` and no `workspace_id` uses the calling thread's workspace. `session_id: "current"` means the calling thread in both tools. (87.1)
- Archive: when the user archives a thread (directly or as a descendant), its run is stopped, its queued messages are dropped, and its active scheduled tasks are paused without an error. Unarchiving leaves them paused. (87.2)
- New agent tool `stop_child_thread`: a parent stops a running direct child (run ended, queue dropped, idle) with a stated reason that is shown in the child's transcript. `send_message_to_thread` gets an `urgent` option that delivers the message to a running child before its current run ends (pi steering). (87.3)
- Done: when a lead's task enters the done stage, the app stops every running thread the lead started (directly or further down) and completes every active scheduled task created by or targeting the lead or those threads. No agent tool call is involved. (87.4)
- Push guard: the lifecycle plugin refuses a `git push` from any thread of a lifecycle task when the pull request of the branch being pushed is merged or closed. (87.4, decided with the user: a code guard on top of the instruction rules)
- Instructions: the babysitter re-checks the pull request right before every push and pushes nothing if it is merged or closed; it creates its wake-up with `session_id: "current"`. The lead stops the babysitter, or confirms it is idle, before merging. (87.4)

Out of scope: an agent tool to delete scheduled tasks; the babysitter's effort rule (TASK-125); the lead's custom babysitter brief noted in TASK-87.

## Capabilities

### New Capabilities

- `scheduled-tasks`: turning a scheduled task off by status alone, and how the scheduled-task tools pick a thread.
- `thread-archive`: what archiving a thread stops, and what unarchiving does not restart.
- `child-thread-control`: a parent stopping a running child, and sending it an urgent message.
- `push-guard`: refusing pushes to a branch whose pull request is merged or closed.

### Modified Capabilities

- `task-stages`: entering done stands down the task's threads and scheduled tasks.
- `role-instructions`: babysitter push and wake-up rules; the lead stops the babysitter before merging.

## Impact

- App: `apps/desktop/electron/scheduled-tasks/app-store-scheduled-tasks.ts`, `scheduled-task-runtime.ts`; `apps/desktop/electron/workspace/app-store-workspace.ts` (archive); `apps/desktop/electron/orchestration/orchestration-runtime.ts`, `app-store-orchestration.ts` (new tool, urgent option, task-done event); `apps/desktop/electron/main.ts` (bridge); `packages/pi-sdk-driver/src/session-supervisor.ts` (a displayed note on a thread).
- Plugin: `plugins/lifecycle/extensions/lifecycle.ts` (push guard, task-done event), a new `plugins/lifecycle/src/push-guard.ts`, `plugins/lifecycle/prompts/babysitter.md`, `plugins/lifecycle/prompts/lead.md`.
- Tests: `apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts`; new `apps/desktop/tests/core/thread-archive-stops-work.spec.ts`, `stop-child-thread.spec.ts`, `task-done-stand-down.spec.ts`; new `plugins/lifecycle/test/push-guard.test.ts`, `lifecycle-push-guard.test.ts`, `task-done.test.ts`; added cases in `plugins/lifecycle/test/prompts.test.ts`.
- Incidental: reformats `openspec/changes/archive/2026-12-06-simplify-sidebar-thread-indicators/design.md` (2 blank lines). It fails `prettier --check` on `jk` itself, so `pnpm check` cannot pass on any branch without it.
- Overlap: open PR #25 also edits the lead's Monitor section; whichever merges second merges `jk` and resolves it.
