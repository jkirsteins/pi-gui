## Why

The user goes back to an earlier point in a thread with `/tree`. Pi moves to that branch in memory only. Its session file still ends on the old branch. The app often reads the thread from that file, so the old branch stays on screen. After a restart the switch is lost: the thread is on the old branch, and the next message continues from there. This is backlog task TASK-473.35.

The user chose to save the switch over a fix of the reload only, because the restart is part of the problem.

## What Changes

- A `/tree` switch without a summary adds one small hidden entry to the session file, at the chosen point. The file and pi's memory then agree.
- The desktop shows the chosen branch within 150 ms, and still shows it after a thread switch and after a restart. The next message continues from it.
- A phone that has the thread open drops the old branch too. The phone gets no change of its own.
- A switch that an extension makes is saved in the same way. The thread shows it the next time the app reads the thread again, and after a restart.
- `/tree` still marks the chosen point as the current one. The hidden entry shows nowhere and never reaches the model.

Known gap, as today: after an extension's switch, the open thread and the phone can show the old branch until the app reads the thread again. In practice that happens when the user comes back to the app window. The next message already continues from the chosen branch. The live update is a separate backlog task.

Not in this change: the live update after an extension's switch, `/tree` on the phone, switches that were lost before this fix, switches with a summary (pi saves those), the look of the `/tree` window, and pi itself.

## Capabilities

### New Capabilities

- `thread-branch-switch`: a switch to another branch of a thread is saved, and the user's own switch shows on every surface.

### Modified Capabilities

None.

## Impact

- `packages/pi-sdk-driver/src/session-supervisor.ts`: saves the switch and reports the chosen point. This is the only product file that changes.
- Session files: one hidden entry per switch without a summary. Terminal pi reads such a file as before, and also opens it on the chosen branch.
- `live-update-spike.patch` in this change folder: a saved copy of the dropped live update, for backlog task TASK-473.38. It is a reference document only. Nothing applies, builds or ships it.
