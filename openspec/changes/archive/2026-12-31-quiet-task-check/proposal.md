## Why

A thread can stop working and nobody notices. Its run can die inside a command, its tool call can hang, or its model provider can fail. The thread above it waits for a report that never comes, so the whole task stalls until the user looks. This happened in five workflow subtasks. In three of them the subtask's lead itself was the stuck part.

Backlog task: TASK-85.

## What Changes

- pi-gui checks once a minute whether work under a writable thread has gone silent. Silent means that the threads themselves wrote nothing for 45 minutes. A message that arrives, a running label or an open tool call does not count as writing.
- **Workflow subtask.** pi-gui judges the lead, its workers and its helpers as one group. When the whole group is silent, it messages the workflow thread.
- **Regular task.** When a worker or helper is in the middle of its work and is silent, pi-gui messages the task's lead. The lead itself is not watched.
- The message names the silent threads and when each last wrote. It says that it may be a false alarm, and that the recipient must check for itself. The standing instructions of the lead and of the workflow thread say the same.
- pi-gui sends nothing while the work waits for an open card, an MCP sign-in, a pause or the merge queue.
- pi-gui sends at most 2 messages per silent period, 45 minutes apart. If there is still no activity 45 minutes after the second message, the user gets one "Task stalled" notification, and the task's sidebar row gets a stalled mark. New activity clears both the count and the mark.
- An app restart does not repeat a message or the notification, and work that was silent before the restart is still found.

Not in this change: a watch on a regular lead, a second escalation level, a setting for the 45 minutes, a stalled mark on the phone, and the faults that made the threads stop. The run-ended notice stays as it is.

## Capabilities

### New Capabilities

- `silence-watch`: which work is watched, what counts as silence, and what pi-gui sends when.

### Modified Capabilities

- `desktop-notifications`: the "Task stalled" notification.
- `sidebar-child-activity`: the stalled mark and its place in the order of the marks.

## Impact

- New `apps/desktop/electron/orchestration/silence-watch.ts` (the rule), `silence-watch-store.ts` (the saved file) and `last-own-write.ts` (reads the end of a session file).
- `apps/desktop/electron/application/app-store.ts`: wiring, on the existing 60-second workflow timer.
- `apps/desktop/electron/platform/thread-notifier.ts` and `electron/main.ts`: the notification and one test hook.
- `apps/desktop/contracts/desktop-state.ts` and `contracts/thread-groups.ts`, `src/features/threads/sidebar.tsx`, `src/features/conversation/task-pills.tsx` and their styles: the mark.
- `crates/pi-client-core/src/thread_marks.rs`: the mark in the shared order. `crates/pi-remote-core/src/mirror.rs`: one match arm.
- `plugins/lifecycle/prompts/lead.md` and `apps/desktop/electron/workflows/workflow-agent-prompt.ts`: the standing instructions.
