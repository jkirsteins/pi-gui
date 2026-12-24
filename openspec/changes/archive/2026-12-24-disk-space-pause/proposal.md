## Why

The user has run out of disk space several times while many pi-gui threads ran. Threads then fail in confusing ways. For example, a new thread's setup failed with `fatal: cannot lock ref ... No space left on device` from `git worktree add`. On the phone the failed step showed only `Creating worktree: Command fail...`, cut to one line and not tappable. Nobody could tell what happened.

pi-gui already pauses low-priority work when the CPU is busy (the load pause). It has nothing for disk space.

## What Changes

- pi-gui reads the free space of every disk it uses: its data folder, its worktrees folder and the folder of each open project. The lowest free space decides.
- Two levels, both editable in Settings > Agent turns, on by default:
  - **Low disk** (below 50 GB free): the turn gate holds the same low-priority starts as the load pause (scheduled-task runs, reviewers, babysitters). They show "Paused - low disk space" with "Resume anyway".
  - **Critical disk** (below 10 GB free): the turn gate holds every new start, also the user's own messages, and a new thread waits before its setup. Every running turn is stopped at once, like "Stop now", with its queue kept. Held and stopped threads show "Paused - disk almost full" with "Resume anyway".
- A level ends when free space rises 2 GB above it. Then held starts and waiting new threads go on by themselves, and each queued message arrives once. Threads that were stopped do not continue on their own: they show "Paused - disk was almost full" with "Resume". Resume continues each one with a note that says why it was stopped.
- While either level holds, a banner shows the free space and what is paused: on the desktop at the top of every view, and on the phone in the banner of the thread list and thread screens.
- A failed setup step shows a short plain summary. A full disk reads "Disk full: free up space on your Mac.". Any other error shows its first real error line (such as the `fatal: ...` line), not the command. The desktop shows the raw error below the summary. On the phone the failed step is tappable and opens the full raw error.
- Not changing: the CPU load pause, the turn limit, Pause, Stop and Resume behave as today.

## Capabilities

### New Capabilities

- `disk-space-pause`: free-space readings and levels, what the turn gate holds at each level, the stop at the critical level and the Resume after it, the wait of a new thread, the settings, and the banner on the desktop and the phone.
- `failure-summary`: the plain summary of a failed setup step on the desktop and the phone, and the full raw error on the phone.

### Modified Capabilities

None. The existing requirements of `load-pause`, `turn-slots`, `thread-pause`, `thread-setup` and `provider-limit-status` keep their text and their checks.

## Impact

- Main: a new disk monitor next to the load monitor (`apps/desktop/electron/turn-gate/`), the turn gate, the pause owner (`apps/desktop/electron/thread-pause/`), the composer send path, the thread start runner, settings persistence and IPC validation, a test hook.
- Renderer: Settings > Agent turns, the turn wait chip, the pause header, sidebar marks, the thread start view, a new banner in `App.tsx`.
- Phone: the desktop projection (`phone-projection.ts`), one optional field in the protocol crate's `ToolCall` (no version change), the core's `ToolRowView`, the iOS `ToolGroupView` and the demo data.
- Saved files: `thread-pauses.json` gets an optional `cause` per tree. Saved UI state gets three optional turn settings.
