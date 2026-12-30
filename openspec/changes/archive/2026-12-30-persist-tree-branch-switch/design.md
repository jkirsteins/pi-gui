## Context

Pi's `navigateTree` without a summary changes only the leaf in memory. When pi opens a session file, the leaf is the last entry in the file. So the file and the memory disagree until the next message.

`getTranscript` in the driver reads the file when the thread is idle and the file is newer than a baseline (`shouldTailFromDisk`). The baseline is set when the thread opens. So the first messages the app itself saves make the file newer, and the next read brings the old branch back.

## Facts checked

A spike ran in a clone, with the real Electron app and a scripted model. The thread had "one", "two" and their answers. "Off" is without the fix.

| Question | Result |
| --- | --- |
| Does the bug show with no other writer to the file? | Yes. The read after the switch came from the file, 1.3 to 2.2 s newer than the baseline. The app was the only writer. |
| Off: what does the user get? | The old branch stays on screen (measured until 5 s), after a thread switch and after a restart. The next message continues from the old branch. |
| Fix: switch to the answer to "one" | Right on screen, after a thread switch and after a restart. `/tree` marks it as current. The model then gets "one", its answer, "three". |
| Fix: switch to before the first message | Right in the same places. The model gets "three" only. |
| Fix: time from the click to the chosen branch | 34 to 133 ms, median about 57 ms, in 20 switches. The machine was very busy (load average above 400). |
| Fix: a phone with the thread open | It gets one change that starts at item 2 with no entries, which drops the old branch. A new snapshot has "one" and its answer only. |
| Null parent, a later point, the same point again | The reopened file gives the same context as the memory each time, and the tree reports the chosen point. Picking the same user message again adds one more hidden entry, which has no effect. |
| Switch with a label | Pi appends its own label entry at the chosen point. That saves the switch, so the app adds nothing. |
| Extension that switches | Off: the old branch comes back after the window gets the focus and after a restart. With the entry: right in both cases, and the model then gets "one", its answer, "three". Until then the open thread shows the old branch, on and off. |
| Existing tree test that switches branches, 10 times | Off: 10 of 10 failed, 7 on the old branch and 3 on a slow quit. Fix: 10 of 10 passed. |
| Whole `tree-command.spec.ts`, 10 times | Fix: 39 of 40 passed. The one failure was a quit that took more than 120 s, not `/tree`. |
| Changes by another program | Fix: `external-change-sync` and `transcript-staleness` passed 4 of 4 in the last run. The first run failed on slow quits only. Off had one slow quit too. |
| This scope alone, on the code of `jk` (one product file) | All scenarios pass. Switch times 235, 30, 32 and 42 ms, median 37 ms. The tree test that switches branches passed 5 of 5. Driver tests: 391 passed, none failed. Typecheck passes. |

The slow quit comes with the busy machine: it happens with and without the fix. A gate run at such a time can fail on it.

## Decisions

### 1. Save the switch as a hidden entry

`saveBranchSwitch(manager)` in `session-supervisor.ts` appends a custom entry of type `pi-gui-branch-switch` with no data, then calls `forcePersistPiSession`. The billing entry is saved in the same way. It does nothing when the leaf is already the last entry in the file. That covers a switch with a summary, a switch with a label, and a switch to the end of the file.

Call it after `navigateTree` returns and was not cancelled or aborted, and before `syncRecordAfterSessionMutation`. Both callers do this: `navigateSessionTree` and the extension's `navigateTree` in `createCommandContextActions`.

The rule for reading from the file stays as it is, so changes by another program still show. Not chosen: a fix of the reload only. It loses the switch on a restart.

### 2. `/tree` reports the chosen point

The hidden entry becomes the leaf, and `/tree` hides custom entries, so the current mark would be lost. `chosenLeafId(manager)` walks up from the leaf past `pi-gui-branch-switch` entries. `getSessionTree` returns it as `leafId`. It can be `null`.

### 3. An extension's switch is saved, but the open thread does not update at once

The extension's `navigateTree` calls `saveBranchSwitch` and otherwise acts as on `jk`. The user's own `/tree` needs nothing more, because the app already reads the thread again after it (`navigateSessionTree` in `app-store.ts`).

**Known gap.** After an extension's switch, the open thread can show the old branch until the app reads the thread again. The phone shows the same rows as the desktop. The next message continues from the chosen branch, but its row shows below the old rows. This is as on `jk`. Checked in the real app:

| Step after an extension's switch | What the thread shows |
| --- | --- |
| Nothing | The old branch |
| Open another thread and come back | The old branch. The app keeps the rows of a loaded thread. |
| Send the next message | The old branch and the new message. The model gets the chosen branch. |
| The window gets the focus again, and the thread does not run | The chosen branch, because the session file has changed |
| Restart | The chosen branch |

From the code, the user's own `/tree`, `/compact` and `/reload` read the thread again too.

**Dropped: the live update.** The driver sent the chosen branch with an event, and main merged it with the rows that main had added itself. It worked in a spike, but it was too large for this task: the reported bug is the user's own `/tree`. It gets its own backlog task. The spike is commit `b26523d11` in a clone that is deleted with this worktree. `live-update-spike.patch` in this folder has its source changes, and applies on commit `508012422` of pull request #324.

### 4. No change for the phone

The phone gets the same transcript from main, and it already accepts a change that drops entries. A test holds this for the user's own switch.

## Risks

- An older app version opens the file on the chosen branch too, but its `/tree` shows no current mark until the next message.
- Each switch adds one short line to the session file.
- After an extension's switch, the open thread can show the old branch for a time (Decision 3).

## Review bar

The checks prove, in the real app with a scripted model:

- what the thread shows after a switch, after a thread switch and after a restart, and what the model receives next;
- the same for an extension's switch, after the window gets the focus again and after a restart;
- the saved file against the memory for each kind of switch, with the real supervisor and pi's real session files;
- the transcript changes that a paired phone receives.

They leave out:

- the phone app's own screen: the check compares the data the phone gets, not pixels;
- changes by another program: the existing `external-change-sync` and `transcript-staleness` tests cover them (task 3.1);
- the existing `/tree` tests: task 1.4 runs them 10 times in a row;
- the time on a slow machine: the check uses the median of 4 switches;
- what the open thread and the phone show between an extension's switch and the next read (the known gap in Decision 3);
- the sidebar activity line under a thread name (`session.activity`, from `ThreadActivityOwner`): after a switch it keeps the last run's text until the next run. This is accepted, because the line says what the thread did last, not which branch is shown.

A finding blocks when a surface shows a branch that was not chosen, apart from the known gap in Decision 3, a switch is lost, or the hidden entry shows or reaches the model. Other findings do not block.
