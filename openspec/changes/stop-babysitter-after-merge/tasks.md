# Tasks

Write each named test first, see it fail, then implement. Commit and push after each group whose scenarios pass.

## 1. Scheduled tasks (spec: scheduled-tasks)

- [x] 1.1 In `apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts` add "a status-only pause or complete works when the target thread is archived", "a status-only pause works when the target thread is missing" and "reactivating or rebinding to an archived or missing thread is still refused"; then change `updateScheduledTask` to check the target only when the target changes or the result is active
- [x] 1.2 Add "update tool with session_id and no workspace_id uses the calling thread's workspace" and "session_id current binds the calling thread in create and update"; then pass the caller's workspace and session id into `parseTarget` in `scheduled-task-runtime.ts` and resolve `"current"`

## 2. Archive stops work (spec: thread-archive)

- [x] 2.1 Add "pausing for archived threads records no error and the task does not fire" to the unit spec; add the scheduled-task owner method that pauses active existing-thread schedules of given threads without touching `lastError` or `runs`
- [x] 2.2 Write `apps/desktop/tests/core/thread-archive-stops-work.spec.ts` with "archiving a parent stops its running child, drops its queued message and pauses its schedule" and "unarchiving a thread leaves its schedule paused"; then make `archiveSession` run the Stop steps for each busy archived thread and pause their schedules

## 3. Stop and urgent message (spec: child-thread-control)

- [x] 3.1 Write `apps/desktop/tests/core/stop-child-thread.spec.ts` with "a parent stops a child mid-tool-call and then archives it", "stopping a thread that is not a direct child is refused" and "the stopped child's transcript says its parent stopped it"; then add the `stop_child_thread` tool, its bridge and store method, and the driver's displayed note
- [x] 3.2 Add "an urgent message reaches a running child before its run ends"; then add `urgent` to `send_message_to_thread` (steer for a running recipient)

## 4. Push guard (spec: push-guard)

- [x] 4.1 Write `plugins/lifecycle/test/push-guard.test.ts` with the five named tests; then add `plugins/lifecycle/src/push-guard.ts`
- [x] 4.2 Write `plugins/lifecycle/test/lifecycle-push-guard.test.ts` with "the plugin refuses a git push in a task thread whose pull request is merged"; then call the guard from the plugin's `tool_call` handler for `bash`

## 5. Done stands the task down (spec: task-stages)

- [x] 5.1 Write `plugins/lifecycle/test/task-done.test.ts` with "only a lead entering done signals the app to stand the task down"; then emit `pi-gui:task-done` after a lead's `set_stage` writes `done`
- [x] 5.2 Write `apps/desktop/tests/core/task-done-stand-down.spec.ts` with "entering done stops the running babysitter and completes the task's schedules" and "entering done leaves threads and schedules outside the task alone"; then listen for the event in the orchestration extension and add `standDownTask` to the bridge and store

## 6. Instructions (spec: role-instructions)

- [ ] 6.1 Add "the babysitter re-checks the pull request before every push", "the babysitter creates its wake-up with session_id current" and "the lead stops the babysitter before merging" to `plugins/lifecycle/test/prompts.test.ts`; then edit `plugins/lifecycle/prompts/babysitter.md` and the Monitor section of `plugins/lifecycle/prompts/lead.md`

## 7. Wrap-up

- [ ] 7.1 Run `pnpm check`, `node --test "plugins/lifecycle/test/**/*.test.ts"` and the existing `apps/desktop/tests/core/archive-finished-task.spec.ts`, `thread-hierarchy-archive.spec.ts`, `scheduled-tasks.spec.ts` and `orchestration-runtime-tools.spec.ts`; all pass
