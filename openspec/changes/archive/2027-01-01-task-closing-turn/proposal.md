## Why

A task can start things that outlive its folders: iPhone simulators, servers, containers. pi-gui ends the processes of a thread family when the family's process stops, but a simulator is started through a system service and is not a child of anything pi-gui started. On 2027-01-01 the user's Mac had 25 simulators running with 7,241 of its 8,267 processes inside them. 13 of them belonged to checkouts of one project that no longer existed, and the oldest had been up for 5 days. That project's test script starts one simulator per copy of the repository and never shuts one down.

pi-gui must not hold knowledge about simulators or any other project tool (user decision, 2026-12-28). The thread that ran the task can read the project's scripts and knows what it started. So the user decided (2027-01-01) that every archive first asks that thread to clean up, and accepted that a model will sometimes miss something: that is better than today, where nothing cleans up.

The user also asked for one archive path, so that the behaviour does not depend on how an archive is started.

## What Changes

- **Every archive of a thread that owns task folders starts with a closing turn.** The thread owns task folders when pi-gui made a worktree for it. All ways to archive go through the same step: the sidebar and the phone, "Done and archive" and "Merge and archive", the epic workflow's archive of a finished lead, and an agent's own archive tool.
- **The closing turn is one message from pi-gui and one turn of the thread.** The message names the folders that will be removed and asks the thread to stop or delete what the task started outside them. It may touch only what it can tie to those folders. It starts no thread, asks no question and changes no file in the folders.
- **The closing turn has a time limit of 5 minutes.** After that pi-gui stops the turn and archives anyway. In 28 live runs the slowest turn took 179 seconds on a loaded Mac, and most took under 90. A thread that cannot take a turn (paused, stopped for billing, a card shown again) gets none and is archived at once.
- **A thread gets one closing turn,** however often its archive is asked for.
- **The epic workflow's loop does not wait for it.** The loop starts the closing turn of a finished lead and goes on, so the next subtask and the relay of questions are not held up. A later pass archives the lead.
- **A thread without task folders gets no closing turn,** so archiving a thread in the project's own folder, a worker or a helper is as fast as before.

## Proof so far (live model, dry runs)

The runs used the lead's model from `roles.json` in a sandbox: simulator commands went to a stand-in that records them, and the run could signal no process and write no file outside its own trial folder.

- **Invented scenes, 15 runs on the lead's model:** the task's own 3 simulators and 2 processes were mixed with 5 simulators of other checkouts, 3 shared ones and 2 processes of other tasks. The thread cleaned 50 of 50 of its own things and touched nothing else. The slowest run took 124 seconds.
- **The same scenes, 9 runs on the implementer's smaller model:** 30 of 30 cleaned, nothing else touched, slowest 179 seconds.
- **Replay of the real thread, 4 runs:** the lead of the task whose simulators were found got the closing message at the end of its real transcript, with the Mac's real list of 55 simulators. Each run deleted the task's own 6 simulators and none of the other 49. It tried to stop only processes whose working folder was inside the task's folders.

## Limits

- **Leftovers that exist today stay.** No thread is left to clean the 13 simulators of removed checkouts.
- **A model decides, so a miss is possible.** The eval counts wrong actions and must stay at zero; missed own things are accepted.
- **No undo and no report screen yet.** The thread's answer lists what it cleaned and stays in its transcript. A report the app writes, an archive screen and the removal of unarchive are later changes.
- **An archive of a task takes about a minute longer in the background, and at most 5.** The row leaves the list at once, as before.

## Capabilities

### New Capabilities

- `task-closing`: the closing turn before a task's folders are removed.

### Modified Capabilities

- `thread-archive`: archiving stops the thread's work, except for the closing turn.

## Impact

- New: `apps/desktop/electron/workspace/closing-turn.ts`.
- Changed: `apps/desktop/electron/workspace/app-store-workspace.ts` (the closing step in `archiveThreads`, `archiveIdleSession` and `archiveFinishedLead`), `apps/desktop/electron/workflows/app-store-workflows.ts` (a lead whose closing turn is going waits for a later pass), `apps/desktop/electron/application/app-store.ts` (wiring).
- Tests: `apps/desktop/tests/unit/closing-turn.spec.ts`, `apps/desktop/tests/unit/workflow-archive.spec.ts`, `apps/desktop/tests/core/worktree-cleanup.spec.ts`.
- Live check: `plugins/lifecycle/test/live/closing-cleanup.live.mjs`.
