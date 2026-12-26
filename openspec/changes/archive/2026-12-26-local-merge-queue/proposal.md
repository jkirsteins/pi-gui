## Why

Several tasks often become ready to merge into the same repository and base branch at about the same time. Today each approved task merges at once. Every merge moves the base, so every other ready task must merge the base in, run CI again and fix conflicts again. That work repeats after every merge. Backlog task TASK-143 asks for a local merge queue so that this work happens once per task.

## What Changes

- A merge approval puts the task in a local merge queue instead of starting a merge. This covers the merge card's "Merge and archive" and "Merge, keep open", the user typing "merge" (the lead calls a new tool `join_merge_queue`), the epic workflow's automatic approval, and a merge the lead decides on "Lead decides". The archive choice is kept and applied when the task is done.
- The queue has one lane per repository and base branch. Lanes run in parallel. A lane works on one task at a time, its head, in the order the tasks joined. Only the head is updated against the base. Waiting tasks are not updated early.
- The queue is app code in the desktop main process. It never edits code and never merges. It picks the head, wakes the head's lead with a message, watches the pull request, re-runs failed CI jobs once, enforces time limits, ejects a stuck head and pauses a lane after 3 ejects in a row. It relies only on the pull request's own CI checks.
- The head's lead does the work with its own workers. The PR Babysitter merges the base into the branch (never a rebase), the implementer makes real code fixes, and the lead merges with a merge commit pinned to the commit that passed CI, after it checks that the base has not moved.
- An ejected task stays approved. Its workers fix the cause outside the queue. When its pull request is ready again, the queue puts it back at the end of its lane by itself, with no new merge card. The eject shows the reason in the thread and notifies the user on the desktop and the phone.
- A task leaves the queue when the user removes it ("Leave queue", which also clears the approval and brings the merge card back), when it merges, when its pull request closes, when it leaves the Merge stage, or when its thread is archived.
- While a task is approved and not merged, its thread row and its thread say so and what it does, for example "Approved for merge - 2 of 3 in queue", "Approved for merge - updating with base" or "Approved for merge - fixing CI". The thread also shows the lane, whether it is the head, how long the step has run, and a "Leave queue" button.
- The sidebar gets one "Merge queue" section for all projects, grouped by lane, with an activity mark per lane, a "Leave queue" button per row and "Resume" for a paused lane.
- The phone gets the same section, the same approved line on thread rows, the same place in the thread screen and the same "Leave queue" and "Resume" controls.
- The queue is saved in the app's data folder and survives a restart. It runs only while the desktop app is open.
- The lifecycle plugin changes to match: the merge card and the workflow join the queue, the user's Leave queue or leaving the Merge stage clears the approval, a branch that is only behind its base still counts as ready, and the "Merge and archive" choice no longer hides the thread at once.
- The lead's, workflow lead's and PR Babysitter's instructions change: the lead merges only when the queue says the task is at the head, keeps an ejected task approved and has it fixed, and the babysitter no longer merges the base in just because the base moved.

Not changing: the merge card's title and options, the rest of the task lifecycle, and the existing CI checks.

## Capabilities

### New Capabilities

- `merge-queue`: the local merge queue: lanes, the head's steps, ejecting to fixing and rejoining, leaving, lane pause, saving, the approved line, and how the thread and the sidebar show it.

### Modified Capabilities

- `task-stages`: the merge card and the workflow's approval join the queue; the new `join_merge_queue` tool and the queue's leave command; an approval stands while queued, also after an eject, and is cleared by Leave queue or when the task leaves monitor; the readiness rule ignores `BEHIND`; "Merge and archive" announces the archive only at Done.
- `lead-decisions`: a lead-decided merge records the lead's approval and joins the merge queue instead of getting a `merge-approved` message; it stands in the queue, and a user's merge card answer can still replace it.
- `epic-workflow`: a workflow lead's safe pull request joins the merge queue instead of getting a `merge-approved` message.
- `role-instructions`: the lead merges only at the head of the queue, on the tested commit, and has an ejected task fixed without a new approval; the babysitter updates the branch only for conflicts or when the lead asks.
- `sidebar-quick-answers`: a Merge quick answer joins the queue and the row stays until Done.
- `desktop-notifications`: an eject notifies on the desktop and the phone.
- `remote-protocol`: the envelope carries the merge queue, the approved line and the two actions.
- `desktop-remote-api`: the phone gets the merge queue and the approved line, and its actions run the desktop's actions.
- `remote-client-core`: the phone core shows the merge queue and the approved line, and gates its actions.
- `ios-app`: the phone shows the Merge queue section, the approved line and the thread's place.

## Impact

- `plugins/lifecycle`: `extensions/lifecycle.ts` (merge card, `settleMonitor`, `set_stage`, new tool and command), `src/merge-ready.ts`, `src/state.ts`, prompts `lead.md`, `workflow-lead.md`, `babysitter.md`.
- Desktop main: new `apps/desktop/electron/merge-queue/` owner, store and `gh` adapter; `orchestration-runtime.ts` (bus event to main), `app-store.ts` (owner wiring, timer, IPC), `thread-notifier.ts`.
- Desktop contracts and renderer: new `apps/desktop/contracts/merge-queue.ts`, `DesktopAppState.mergeQueue`, the sidebar model's merge status line, IPC `leaveMergeQueue` and `resumeMergeLane`, the thread view and the sidebar.
- Remote: `crates/pi-remote-protocol` (protocol version 14), `apps/desktop/electron/remote/` projection and commands, `crates/pi-remote-core`, `apps/ios`.
- New file in the app's data folder: `merge-queue.json`.
