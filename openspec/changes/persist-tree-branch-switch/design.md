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
| Extension that switches | Off: old branch on screen. With only the entry and a reload after the command, or with the entry and Decision 3: right. |
| Existing tree test that switches branches, 10 times | Off: 10 of 10 failed, 7 on the old branch and 3 on a slow quit. Fix: 10 of 10 passed. |
| Whole `tree-command.spec.ts`, 10 times | Fix: 39 of 40 passed. The one failure was a quit that took more than 120 s, not `/tree`. |
| Changes by another program | Fix: `external-change-sync` and `transcript-staleness` passed 4 of 4 in the last run. The first run failed on slow quits only. Off had one slow quit too. |
| Driver tests | Fix: 389 passed, none failed. |

The slow quit comes with the busy machine: it happens with and without the fix. A gate run at such a time can fail on it.

## Decisions

### 1. Save the switch as a hidden entry

`saveBranchSwitch(manager)` in `session-supervisor.ts` appends a custom entry of type `pi-gui-branch-switch` with no data, then calls `forcePersistPiSession`. The billing entry is saved in the same way. It does nothing when the leaf is already the last entry in the file. That covers a switch with a summary, a switch with a label, and a switch to the end of the file.

Call it after `navigateTree` returns and was not cancelled or aborted, and before `syncRecordAfterSessionMutation`. Both callers do this: `navigateSessionTree` and the extension's `navigateTree` in `createCommandContextActions`.

The rule for reading from the file stays as it is, so changes by another program still show. Not chosen: a fix of the reload only. It loses the switch on a restart.

### 2. `/tree` reports the chosen point

The hidden entry becomes the leaf, and `/tree` hides custom entries, so the current mark would be lost. `chosenLeafId(manager)` walks up from the leaf past `pi-gui-branch-switch` entries. `getSessionTree` returns it as `leafId`. It can be `null`.

### 3. An extension's switch sends the transcript with its event

The window already reloads after its own switch. An extension's switch only sends `sessionUpdated`, which has no transcript, so the entry alone leaves the old branch on screen.

`SessionUpdatedEvent` gets an optional `transcript`. The extension's `navigateTree` sends it, from memory. `handleSessionEvent` replaces the cached transcript with it. No renderer code changes.

It is sent at the moment pi installs the branch, and in the same queue as the reply's events. pi lets a `session_tree` handler start a reply, and a transcript sent after that handler would replace the words already received, because it holds only saved messages. A hidden extension of the driver (`tree-switch-extension.ts`) handles `session_tree` and only queues the transcript. pi loads inline extensions after file extensions, so the loader's `extensionsOverride` moves this one to the front. pi applies both again on every reload, and nothing is kept for one call. It also runs for the user's own switch, where the later reload stays. The command's own update after the switch is queued too, so it cannot overtake the transcript, and nothing waits for the queue. The tests are `branch-switch-reply.test.mts` and `branch-switch-order.test.mts`.

The transcript can reach main late, behind earlier events of the queue. By then the user may have sent a message. So the event also carries the time of the switch (`switchedAt`), and main (`applySwitchedBranch`) keeps the user messages and activity rows that it added since then and that the transcript does not hold. Those are the rows main writes itself. Replies, tool rows and summaries come only from driver events, which keep their order, so an old-branch one goes even when main made its row late. The same rule covers the user's own switch, so the app's reload does not wait for the queue. The test is `apps/desktop/tests/unit/switched-branch.spec.ts`.

The user's own switch reloads after the handlers and can still replace such a reply. This change does not alter that.

A plain reload after the command is smaller, and it passed on screen in the spike. It is not chosen, for these reasons from reading the code:

- It runs when the command ends. A command that switches and then works for a minute shows the old branch for that minute.
- It is not in order with the events of a reply that the command started, so it can replace a reply that is still coming in.
- It would run after every extension command, also those that switch nothing.

### 4. No change for the phone

The phone gets the same transcript from main, and it already accepts a change that drops entries. A test holds this.

## Risks

- An older app version opens the file on the chosen branch too, but its `/tree` shows no current mark until the next message.
- Each switch adds one short line to the session file.

## Review bar

The checks prove, in the real app with a scripted model:

- what the thread shows after a switch, after a thread switch and after a restart, and what the model receives next;
- the same for an extension's switch, on screen;
- the saved file against the memory for each kind of switch, with the real supervisor and pi's real session files;
- the transcript changes that a paired phone receives.

They leave out:

- the phone app's own screen: the check compares the data the phone gets, not pixels;
- changes by another program: the existing `external-change-sync` and `transcript-staleness` tests cover them (task 3.1);
- the existing `/tree` tests: task 1.4 runs them 10 times in a row;
- the time on a slow machine: the check uses the median of 4 switches;
- a command that switches the branch and then works for a long time;
- the sidebar activity line under a thread name (`session.activity`, from `ThreadActivityOwner`): after a switch it keeps the last run's text until the next run. This is accepted, because the line says what the thread did last, not which branch is shown.

A finding blocks when a surface shows a branch that was not chosen, a switch is lost, or the hidden entry shows or reaches the model. Other findings do not block.
