# Design

## Context

Incident (TASK-87): after PR #11 merged, its babysitter pushed to the merged branch and left a wake-up nobody but the user could remove. Root causes, as checked on `jk` at 3cb84e5f (after PR #19):

- `updateScheduledTask` (`apps/desktop/electron/scheduled-tasks/app-store-scheduled-tasks.ts`, around line 355) takes `patch.target ?? existing.target` and always refuses a missing or archived existing-thread target, even for a status-only patch.
- `parseUpdate` in `scheduled-task-runtime.ts` calls `parseTarget(params, stringParam(params, "workspace_id"))`, so `session_id` without `workspace_id` has no workspace. `create` passes the caller's workspace as fallback. Neither knows `"current"`.
- User archive (`archiveSession` in `apps/desktop/electron/workspace/app-store-workspace.ts`) cancels the thread's questions (PR #19) and calls `driver.archiveSession`, which only writes `archivedAt`. It does not stop the run, clear the queue or touch scheduled tasks.
- `send_message_to_thread` always queues with `deliverAs: "followUp"` (`app-store-orchestration.ts`), and there is no tool to stop a child.
- Nothing happens to a task's workers or schedules at `set_stage done`.

## Spike results

1. `gh pr list --head <branch> --state all --json number,state,mergedAt` (run on this repo): `pi/this-question-is-m-e93f03` -> `[{"number":19,"state":"MERGED",...}]`; `pi/can-we-move-these-e3e470` -> `OPEN` #25; `jk` and this task's branch -> `[]`. Each answered in about 0.7 s. So the guard can tell merged, closed, open and none apart from the branch name, and the base branch `jk` has no PR.
2. The app's Stop path already does what "stop" needs: `cancelCurrentRun` in `apps/desktop/electron/conversation/app-store-composer.ts` closes pending questions, then the driver's `cancelCurrentRun` (`packages/pi-sdk-driver/src/session-supervisor.ts` line 1703) aborts the run, aborts bash, clears pi's queue and the driver's `queuedMessages`, and sets the thread idle.
3. pi 1.8.0 `AgentSession.sendCustomMessage({ customType, content, display, details }, { triggerTurn })` exists (`dist/core/agent-session.d.ts` line 657); with `triggerTurn` unset an idle session stores the message without starting a turn (docs/extensions.md "sendMessage"). The driver already renders displayed custom messages (`appendCustomMessageItem`), and PR #25's spike showed displayed extension messages appear in the transcript. So the stop note needs no new channel.
4. pi steering (docs/extensions.md line 1645, docs/how-pi-works.md line 13): a steer message is delivered after the current assistant turn's tool calls finish, before the next model call. The driver already supports `deliverAs: "steer"` (`session-supervisor.ts` line 2686).
5. Plugin to app signal: PR #19 proved `pi.events.emit("pi-gui:archive-task", { sessionId })` from the lifecycle plugin reaches the app's orchestration extension, which matches the session id against its own context and calls the bridge in `main.ts` (`orchestration-runtime.ts` line 376, `main.ts` line 196).
6. The plugin can refuse a tool call from `pi.on("tool_call")` with `{ block: true, reason }`; the edit guard does this today (`plugins/lifecycle/extensions/lifecycle.ts` line 358). Plugin tests fake `gh` with a script on `PATH` (`plugins/lifecycle/test/lifecycle-merge-ready.test.ts`).

## Decisions

### Scheduled tasks (87.1)

- In `updateScheduledTask`, check the target only when the patch sets a target or the resulting status is `active`. A status-only `paused`/`completed` patch skips the target and workspace checks. The binding-conflict check also only runs when the target changes.
- `parseUpdate` gets the caller's workspace as fallback, like `parseCreateInput`. In `parseTarget`, `session_id: "current"` (case-sensitive) is replaced by the calling thread's session id; the tool `execute` passes the caller's session id in.

### Archive stops work (87.2)

- `archiveSession` runs, for each thread it archives (children first, as today), the same steps as Stop: close pending questions and call `driver.cancelCurrentRun`, only when the thread is running or has queued messages. Then it pauses that thread's active schedules through a new scheduled-task owner method, for example `pauseScheduledTasksForArchivedThreads(refs)`, which sets `status: "paused"`, clears `nextRunAt`, and leaves `lastError` and `runs` untouched. One persist for the whole archive.
- `unarchiveSession` does not touch schedules (decided for the user: safer default, the backlog task suggested it).
- The agent-level `archiveSessionIfIdle` keeps refusing busy threads; `archive_child_threads` keeps its guidance not to stop children to make them eligible. Stopping is its own tool.

### Stop and urgent message (87.3)

- New tool `stop_child_thread` in `orchestration-runtime.ts` with `thread_id` and `reason` (both required). Its description says it is for a child whose work must end now (for example its PR merged), not a way to make a child eligible for archiving. Bridge method `stopChildThread(ctx, threadId, reason)` -> store: refuse unless the id is a direct child of the caller (same check as `archive_child_threads`, error "Only direct child threads of this thread can be stopped."), run the Stop path above, then add the note.
- The note: a new driver method, for example `appendThreadNote(sessionRef, text)`, calling `session.sendCustomMessage({ customType: "pi-gui-thread-stopped", content, display: true }, {})` on the idle session. Text: `Stopped by parent thread "<parent title>": <reason>`. It becomes part of the child's context, which is what we want if the child is messaged again.
- `send_message_to_thread` gets `urgent` (boolean, default false). `urgent: true` uses `deliverAs: "steer"` for a running recipient; for an idle recipient there is no difference. A shell-command message cannot steer (existing driver rule) and stays refused.

### Done stands the task down (87.4)

- The plugin, after it writes stage `done` in `set_stage` (`lifecycle.ts` around line 656) for a lead, emits `pi.events.emit("pi-gui:task-done", { sessionId })`. A pure helper decides whether to signal, so `plugins/lifecycle/test/task-done.test.ts` can test it, plus one test through the extension.
- The orchestration extension listens like it does for `pi-gui:archive-task` and calls a new bridge method `standDownTask(ctx)`. The store collects the lead's descendants from `childThreadLinks`, runs the Stop path plus a note ("Stopped: the task is done.") on each running descendant, and completes every active schedule whose `originSessionId` or existing-thread target is the lead or a descendant. The lead itself is not stopped: it is the thread running `set_stage`.
- The guard and the Done stand-down cover the gap between merge and done; the prompt rules make a mid-run babysitter rarely reach a push at all.

### Push guard (87.4, user decision)

- New `plugins/lifecycle/src/push-guard.ts`:
  - `pushTarget(command, cwd)`: returns the directory a `git push` runs in, or `undefined` when the command has no `git push` (match `git` followed by optional `-C <dir>`/`-c <k=v>` options and then `push`). Directory: the `-C` argument if present, else the last `cd <dir>` before the push in the same `&&`/`;` chain, else the thread's cwd. Relative paths resolve against the cwd.
  - `pushVerdict(dir, exec)`: `git -C <dir> branch --show-current`; then `gh pr list --head <branch> --state all --json number,state` with a 15 s timeout. Refuse when the list is non-empty and has no `OPEN` entry; the reason names the PR number and `merged` or `closed`. Allow on detached HEAD, on any `git`/`gh` failure or timeout, or on an empty list (fail open: no PR yet is the normal first push, and an unreachable `gh` must not block all work).
- `lifecycle.ts` `tool_call`: for `bash` calls in an active place (any stage), call the guard and return `{ block: true, reason }` on refusal.
- Explicit refspecs that push a different branch than the one checked out (`git push origin HEAD:other`) are judged by the checked-out branch. Accepted limit; agents push the current branch.

### Instructions

- `prompts/babysitter.md`: step 1's wake-up uses `session_id: "current"`; a rule "Immediately before every push, run `gh pr view --json state`; if it is merged or closed, push nothing, complete your scheduled task, report to the lead and stop."
- `prompts/lead.md` Monitor merge steps: a new first step "Stop the PR Babysitter with `stop_child_thread` (reason: merging) unless it is idle." before the `gh pr merge` step.

## Tests

- Unit: `apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts` (existing host fake; add archived and missing sessions to `sessionFromState`).
- Electron core (scripted provider and the real lifecycle plugin, setup as in `apps/desktop/tests/core/archive-finished-task.spec.ts`): `thread-archive-stops-work.spec.ts`, `stop-child-thread.spec.ts`, `task-done-stand-down.spec.ts`. For "mid-tool-call", the scripted child calls a bash command that waits on a file the test controls. For done, the Electron app's `PATH` gets a fake `gh` that reports the PR as `MERGED`, so the Done gate passes and the guard refuses the push.
- Plugin: `push-guard.test.ts` (pure functions with a fake exec and real temp git repos for `-C`/`cd`), `lifecycle-push-guard.test.ts` and `task-done.test.ts` (through the extension with fake handlers, as `lifecycle-merge-ready.test.ts`), `prompts.test.ts`.

## Risks / Trade-offs

- [The guard adds about 1 s of `gh` to every push in a task thread] -> Accepted; pushes are infrequent.
- [Fail-open: with `gh` down the guard lets a push through] -> The Done stand-down and the prompt rules still apply; blocking all pushes when `gh` is down would break the always-push rule.
- [Command parsing misses unusual forms (aliases, scripts that push)] -> The guard catches the forms agents use; the other layers remain.
- [Stopping a running descendant at done could cut off useful work] -> At done the PR is merged; anything still running belongs to a finished task.
- [Conflict with open PR #25 in `prompts/lead.md` Monitor] -> Whichever merges second merges `jk` and resolves it.
