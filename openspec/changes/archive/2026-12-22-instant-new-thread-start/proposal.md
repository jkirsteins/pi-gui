## Why

Starting a thread blocks until the thread is fully set up. On the phone, tapping Send on the New thread sheet shows a spinner for about 30 seconds for a worktree thread. On the desktop, Start thread waits the same way, and the whole window action queue waits with it. The user said: "Whatever it is doing should not block the sheet. We should immediately register the threads and show its actions inline." Backlog task: TASK-281.24.

## What Changes

- A start registers the thread at once, before any slow step. Main answers the desktop New thread screen and the phone right away.
- While the thread is set up, it is a "starting thread": it shows in the desktop sidebar under its project and in the phone's thread list. Its view shows the prompt and the setup steps as tool-like rows, as they run, with the time each step took.
- The steps are "Checking extension flags", "Creating worktree" and "Loading worktree" (Worktree only), "Starting pi" and "Opening thread".
- The starting thread already has the id of the thread it becomes. Main picks the pi session id and the worktree's workspace id before setup. So the phone keeps the same thread id from the answer until the real thread, and needs no protocol change.
- When setup ends, main first sends the first message (prompt and attachments) and starts the auto title, as today. Then every desktop window that shows the starting thread opens the real thread, and the starting thread leaves the list. Until then the sidebar and the phone show the starting thread, not its session, and the phone's commands to it are refused, so nothing can act on the thread before its first message.
- When a step fails, the starting thread stays, marked failed, with the failed step and its error. This includes a failed "Opening thread" step; the created session is then kept. A worktree created before the session exists is removed as today. Nothing is sent. On the desktop a Dismiss button removes it. On the phone it shows as a failed thread.
- Main writes one `[thread-start]` log line with the time of each step when a start ends. A core test prints these times for a Local and a Worktree start.
- **BREAKING (behaviour):** the desktop New thread screen no longer waits on "Starting thread..." until the thread exists, and a setup failure no longer returns the user to New thread with the prompt kept. The action-feedback requirement "Starting a thread shows its progress until the thread opens" is removed.

Out of scope: window responsiveness during a held start (TASK-281.24 AC #2), a spare runtime process (TASK-281.1), title generation off main (TASK-281.34), the fork thread flow, the `start_thread` agent tool, cancelling a running start, restoring a failed start's prompt into New thread, and any change to how worktrees, sessions, models or flags are chosen.

## Capabilities

### New Capabilities

- `thread-setup`: a started thread opens at once, shows its setup steps, sends its first message after setup, keeps its error when setup fails, and records the time of each step.

### Modified Capabilities

- `desktop-remote-api`: a phone start answers as soon as the thread is registered; the phone follows the setup in the thread under the same id; a failed setup shows on the phone. "A phone start keeps every window where it is" is replaced by "A phone start follows its setup and keeps every window where it is".
- `action-feedback`: removes "Starting a thread shows its progress until the thread opens".

## Impact

- `packages/session-driver`, `packages/pi-sdk-driver`: `CreateSessionOptions.sessionId`, passed to pi's `SessionManager.create`.
- `apps/desktop/contracts`: `ThreadStartRecord`, `DesktopAppState.threadStarts`, the view `thread-start` with `selectedStartId`, a sidebar row kind `start`, and `threadStartTranscript`.
- `apps/desktop/electron/workspace/app-store-worktree.ts` and `app-store.ts`: the start runner, the start list, select and dismiss, and the hand-over to windows. `main.ts`: the hand-over hook. IPC and preload: `selectThreadStart`, `dismissThreadStart`.
- `apps/desktop/electron/remote/`: phone projection and phone view list and follow starting threads.
- Renderer: the sidebar start row and the start view.
- Tests: `tests/core/new-thread-start.spec.ts`, `tests/core/remote-api.spec.ts`, `tests/unit/thread-start.spec.ts` (new), `tests/unit/phone-view.spec.ts`, `tests/unit/phone-start.spec.ts`, and the shared start helpers in `tests/helpers/electron-app.ts`.
- No change to the remote protocol crate, the phone's Rust core or the iOS app.
