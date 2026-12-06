## Context

See proposal.md - Why. Evidence from the 2026-12-06 sessions (`~/.pi/agent/sessions`):

- Between 19:54 and 21:17 UTC, 8 worker briefs in 5 task worktrees produced no `lifecycle-role` entry and no model change. Lead threads started in the same window also got no role. Briefs before 19:44 and after 21:24 were assigned within a second. The running app was started at 21:21:29 UTC, so the plugin was not active in the app instance before that restart. Why that build did not run it is not recoverable and is not this change's subject.
- After the restart, the first message each of those threads received was a plain follow-up (for example the lead's "Review fix round 1" sent with `send_message_to_thread`). `nextAssignment` (`plugins/lifecycle/src/assign.ts`) only looks at the message being handled, so it returned `lead`. The input hook then saved `{ role: "lead" }`, and `nameLead` gave the thread the lead's title "[Review] TASK-87: ...". The sidebar shows a `[Stage]` title prefix as a badge.
- pi runs `input` handlers before the message is saved (`_runInputHandlers` in pi-coding-agent `dist/core/agent-session.js`). So inside the hook, the session's earlier entries hold every message before the current one, and the current one is in `event.text`.
- `standDownTask` (`apps/desktop/electron/application/app-store.ts`) already finds every descendant of the lead through `descendantThreads`, stops runs and completes schedules. `archiveSession` (`apps/desktop/electron/workspace/app-store-workspace.ts`) holds the per-thread archive steps: clear pending auto title, unpin, stop run, cancel pending dialogs and questions, `driver.archiveSession`, then pause schedules.
- Pausing schedules on archive only touches active tasks (`turnOffActiveTasks`), so schedules that stand-down has already completed stay completed.

## Goals / Non-Goals

**Goals:**

- A thread's role depends only on its first message.
- Workers leave the sidebar when their task reaches Done, with nothing left running.

**Non-Goals:**

- Repairing threads already saved as leads by mistake. Only 3 exist, all in finished tasks. "A role, once assigned, never changes" stays as it is.
- One worker per role per task (TASK-90).
- Archiving workers at earlier stages. The implementer is reused for review fixes and for the babysitter's fixes, and a new one would lose that context.

## Decisions

1. **Decide the role from the first user message.** In the input hook, when no role is saved, take the text of the first `message` entry with role `user` from `ctx.sessionManager.getEntries()`. If there is none, use `event.text`. Pass that text to `nextAssignment`. Everything after that is unchanged: the model and effort from the role table, the session name, the saved entry, and the blocked path for a bad brief.
   - Alternative: tell child threads apart through orchestration links and never make a child a lead. Rejected: the plugin cannot see those links, and the role would still be wrong (no role rather than implementer).
   - Alternative: the app passes the role when it creates the child. Rejected: it needs a new channel and does not help threads whose brief was already received.
2. **Archive at Done inside `standDownTask`, after the stops and schedule completion.** Children are archived before their parents, the same order as `archiveSession`. The per-thread archive steps are shared with `archiveSession` rather than copied, for example by extracting a helper in `app-store-workspace.ts` that both call. The lead is not archived and the selection is not changed, the same as `archive_child_threads`.
   - Alternative: do it in the plugin through `archive_child_threads`. Rejected: that tool refuses busy threads and depends on an agent call.
3. **Card text "Task done. Archive this thread?"** Workers are already archived when the card shows. "Archive task" still archives the whole family, so a worker the lead starts after Done is archived with it.

## Risks / Trade-offs

- [A worker is needed again after Done] -> It can be restored from the sidebar, or the lead can start a new one. The task is merged by then.
- [The user is looking at a worker when the task enters Done] -> That thread is archived while on screen, the same as when `archive_child_threads` archives it today. No selection change was chosen, to avoid moving the user.
- [A session whose first user message is not text, for example only an image] -> No header is found, so the thread leads. That is the same result as today.
