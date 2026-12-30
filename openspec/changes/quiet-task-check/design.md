## Context

- A workflow thread and a regular task's lead are the threads that the user can write in. The threads under them are read-only.
- TASK-22 already tells a lead when a worker's run ends. Nothing tells anybody when a run does not end, or when a subtask's lead ends its turn and starts nothing.
- `workflowTimer` in `app-store.ts` already runs a pass every 60 seconds.

## Facts checked

| Question | Result | How |
| --- | --- | --- |
| Which signal says that a thread wrote? | The timestamps of its own `assistant` and `toolResult` entries. Thread messages, `usage`, `session_info` and custom entries also land in the file while nothing works. So file time and `updatedAt` are not used. In TASK-473.8 a `usage` entry came 5 minutes into an 8-hour silence. | Read the session files of the five incidents |
| Is reading the end of the file cheap enough? | Yes. Of 1952 real session files, 1936 have an own entry. The slowest read took 0.27 s and the largest was 192 KB, in 64 KB steps from the end. | Spike `signal.py` |
| Would the rule have caught the incidents? | Four of five. The longest gaps between own entries of the group were 543 minutes (TASK-360.13), 478 (TASK-473.8), 75 (TASK-473.18) and 149 (TASK-473.26). In TASK-473.12 the lead kept writing failed replies during the outage, and a person stepped in 25 minutes after the last one. The rule fires there only when the silence lasts 45 minutes. | Spike `wfgaps.py` |
| How often would it have fired? | Of 150 past subtasks, 97 have 190 gaps over 45 minutes. 136 gaps have a question entry inside, so an open card probably explains them. For the other 54 the cause was not checked. A pause, a closed app or a sleeping Mac can explain some of them, so 54 is an upper estimate for this group. | Same spike |
| Does a sleeping PR Babysitter cause messages? | Not in a regular task: its run has ended and its report was sent, so it is not in the middle of its work. In a workflow subtask, 3 of 223 sleeps were over 45 minutes. That is accepted as a rare false alarm. | Same spikes, and `checkChildNotice` |
| Can main find the file of a thread that is not loaded? | Yes, from the catalog in the main process (`sessionFilePath`, or the catalog's session file entry). Do not use `driver.getSessionFilePath`: it asks the runtime process, which can be the stuck part. | Read, and the spike used the same data |
| Does a restart write entries that look like activity? | No. In the pi library, `appendMessage` is called only from `agent-session.js`: for a live message event (line 873) and for a bash command of the user (lines 3401 and 3429). Nothing writes a tool result when a session is loaded. | Read by the lead, calls confirmed with grep |
| Can a core test make a real subtask silent, with and without a card? | Yes. With `setup({ storeTool: true })` in `epic-workflow.spec.ts`, the lead of TASK-1.2 has one entry in `pendingDialogs` while its card is open, also when another thread is selected. After the answer the lead is idle, has no dialog, and its node keeps the status "running" after a workflow tick. The lead has its own sidebar row under the workflow. The notification log records the target thread. | Spike test on the built app, in a copy in the scratch folder. It passed in 30 seconds |
| Can the selection be a pure function over the app state? | Yes. A spike of `watchedWork` ran on real `DesktopAppState` data with the real `taskThreadsOf`, `taskLeadOf` and `workflowLeadOf`. Its test passed. Then 11 faults were put in one at a time, and the test failed for each: the node status filter, `noticeDue`, the running status, the lead, each of the four waits, the step "fixing", archived threads, and subtask leads taken as regular leads. | Spike in a copy in the scratch folder |
| Does delivery wait for the recipient? | It does not wait for the recipient's run, but it does wait for the recipient's runtime: `ensureSessionReady` and `replaceQueuedMessages` are calls to that process, with no deadline. So the watch must not wait for a delivery. It does not touch the draft. | Read, and the reproduction "hung delivery" of the review |
| Can two deliveries to one recipient run at the same time? | Yes. `serializeQueueWrite` in `app-store-composer.ts` puts the queue writes of one thread in a row, so that no message is dropped. | Read |
| Do the fixes of review round 1 work? | Yes. With all three changes in `silence-watch.ts` the unit file passed, with a new test for them. The new test failed for each of four faults: waiting for the delivery, a read error that is not caught, a save error that stops the pass, and a failed save that is not repeated. The restart test, with a look at the saved file at each delivery, failed without the save before the delivery. | Spike in a copy in the scratch folder |

## Decisions

### 1. One owner with the whole rule: `electron/orchestration/silence-watch.ts`

`createSilenceWatch(host)` returns `{ load(), check(), stalledLeads() }`. It is plain logic over a host, like `createWorkflowOwner`.

```ts
/** One piece of watched work: a workflow subtask's group, or one worker or helper. */
export interface WatchedWork {
  readonly key: string; // "subtask:<workflow id>:<task id>" or "thread:<session key>"
  readonly label: string; // "TASK-2 (title)", or the thread's pill label
  readonly lead: SessionRef; // the row that gets the mark
  readonly recipient: SessionRef; // the workflow thread, or the lead
  readonly threads: readonly { readonly ref: SessionRef; readonly label: string }[];
  readonly waiting: boolean;
}

export interface SilenceRecord {
  readonly key: string;
  readonly lead: SessionRef;
  /** ISO time before which silence does not count: first seen, or the end of a wait. */
  readonly from: string;
  readonly waiting?: true;
  readonly sent: 0 | 1 | 2;
  /** ISO time of the check that sent last. */
  readonly sentAt?: string;
  readonly stalled?: true;
}

export interface SilenceWatchHost {
  now(): number;
  facts(): SilenceFacts;
  lastOwnWrite(ref: SessionRef): Promise<number | undefined>;
  read(): Promise<readonly SilenceRecord[]>;
  save(records: readonly SilenceRecord[]): Promise<void>;
  deliver(ref: SessionRef, text: string): Promise<unknown>;
  notifyStalled(work: WatchedWork, silentMs: number): void;
  changed(): void;
}
```

`check()` takes `now` once, at its start, and calls `watchedWork(host.facts())` (Decision 2). It does this for each piece of work:

1. No record: add `{ from: now, sent: 0 }`.
2. `waiting`: replace the record with `{ from: now, waiting: true, sent: 0 }`, unless it is waiting already.
3. The record waits but the work does not: replace it with `{ from: now, sent: 0 }`.
4. `last` is the newest `lastOwnWrite` of the threads. When `sentAt` is set and `last > sentAt`: replace the record with `{ from: last, sent: 0 }`.
5. `silentSince` is the later of `from` and `last`. `due` is the later of `silentSince` and `sentAt`, plus `SILENCE_MS` (45 minutes). When `now < due` or the record is stalled: done.
6. `sent < 2`: set `sent + 1` and `sentAt: now`, save, then start the delivery and go on without waiting for it. Log a failed delivery and do not try again.
7. `sent === 2`: set `stalled: true`, save, then `notifyStalled`.

One failing part does not stop the pass:

- **A delivery that never settles.** The pass does not wait for deliveries, so other work and the later notification about the same work go on.
- **A read that fails.** The error of one `lastOwnWrite` is caught and logged, and the thread counts as one with no known entry. This can give a false alarm, which the user accepts. Leaving the work out would let it stall silently.
- **A save that fails.** The error is caught and logged, and the message or notification still goes out. "Not saved" is kept between checks, so the next check saves again.

*Rejected:* hold the message until a save works. A full disk, or a saved file that cannot be read, would then keep the watch silent for as long as it lasts. The price of the choice is a possible repeat after a restart that comes before a save works.

Records of work that is no longer watched are dropped. The file is written only when a record changes, so it is not written every minute. `changed()` runs when the set of stalled leads changes. A second `check()` does nothing while one is running.

*Rejected:* a timer per thread. It needs its own restart logic. *Rejected:* a field on `noticeDue` and one on the workflow record. The same count would then live in two places.

### 2. What is watched: a pure function in the same file

`silence-watch.ts` also exports the selection. The host passes raw facts and decides nothing, so the unit tests run the real selection and the real rule together.

```ts
export interface SilenceFacts {
  readonly state: Pick<
    DesktopAppState,
    | "workspaces"
    | "childThreadLinks"
    | "orchestrationChildren"
    | "workflows"
    | "mcpWaitsBySession"
    | "mergeQueue"
  >;
  hasOpenCard(ref: SessionRef): boolean;
  isPaused(ref: SessionRef): boolean;
}

export function watchedWork(facts: SilenceFacts): readonly WatchedWork[];
```

A thread is live when its session is in `workspaces` and has no `archivedAt`.

- **Subtask.** Each node with the status "running" and a live `lead`, in a workflow whose thread is live. The threads are `taskThreadsOf(state, lead)`, or the lead alone when that is undefined. The recipient is the workflow thread. `taskThreadsOf` leaves out archived workers and helpers, but it keeps an archived lead, so check that the lead is live first.
- **Regular.** For each live session that is its own `taskLeadOf` and has no `workflowLeadOf`: each entry of `taskThreadsOf` with a role other than "lead". The thread must have the status "running", or a record in `orchestrationChildren` for it must have `noticeDue`. The recipient is the lead. `workflowLeadOf` finds a subtask's lead whatever the node's status, so the workers of a merged subtask are not watched. This covers the helpers of a workflow thread that runs in a task worktree.
- **`waiting`.** For any of the piece's threads: `hasOpenCard`, `isPaused`, or an entry in `mcpWaitsBySession` that is not empty. Or a lane of `mergeQueue` has an entry for `lead` whose step is not "fixing".

The host in `app-store.ts` passes `this.state` as it is and two lookups:

- `hasOpenCard`: `sessionState.extensionUiBySession` has `pendingDialogs` for the thread. Do not read `state.sessionExtensionUiBySession`: it is set only when the whole state is refreshed, so it can be old.
- `isPaused`: `threadPauses.isPaused(ref)`. The `pause` field of a session is added when the state is published.

For `lastOwnWrite` the host finds the file in the main process: `catalogStore.sessions.getSession(ref)` and its `sessionFilePath`, else `catalogStore.getSessionFile(ref)`. No call of the watch waits for a runtime process. A thread with no file in the catalog has no known entry.

A thread that waits for a turn slot or for a provider limit is not in this list, because the confirmed rule names only the four waits. The recipient then sees the reason and does nothing.

*Rejected:* the selection in `app-store.ts` behind a `watched()` host call. The unit tests would replace it, so a wrong status filter or a wrong wait would pass every check.

### 3. The last own entry: `electron/orchestration/last-own-write.ts`

`lastOwnWrite(path): Promise<number | undefined>` reads 64 KB at a time from the end and parses whole lines, newest first. It returns the timestamp of the first entry with `type: "message"` and the role `assistant` or `toolResult`. A line that is not valid JSON is skipped. A missing file gives undefined. The host keeps the last result per path with the file's size and mtime, and reads again only when one of them changed.

A failed reply (`stopReason: "error"`) counts as an own entry. The rule fires once the retries stop.

### 4. The timer, a start and a sleep

`check()` runs in the callback of the existing `workflowTimer`, next to `tickWorkflowsInBackground`. It does not run in the direct call at startup.

The owner keeps `activeFrom` in memory. When there was no earlier check, or the last one is more than 5 minutes old, `activeFrom` is `now`. While `now < activeFrom + 10 minutes`, `check()` does nothing else. One rule covers an app start and a Mac that slept. Without it, each restart sends a message for every subtask that was cut off, although pi-gui has just told those leads to go on. It also gives restored cards time to open again.

### 5. The saved file

`silence-watch.json` in the user data folder, `{ version: 1, records }`, written with `writeFileAtomicQueued` and read with `readJsonWithBackup`, as in `workflow-store.ts`. A file that cannot be read is logged, and the watch starts with no records. `load()` runs at startup before the first state is published, so a saved stalled mark shows at once.

### 6. The message

`silenceMessage(work, lastWrites, now, sent)` in `silence-watch.ts`. It is delivered like a workflow message, with `appSender: { kind: "pi-gui" }`:

```text
[Silence check] TASK-2 (Fix the list) has written nothing for 45 minutes.

- Lead (thread <id>): last wrote 50 minutes ago, at 2026-12-30T14:05:00.000Z
- Implementer (thread <id>): has not written yet

This may be a false alarm. Check the threads and their last step yourself with read_thread before you act. If the work is moving, for example a long command or test run, do nothing. If it has stopped, get it going again.
```

The second message adds one line: "This is the second and last message about this silence. In 45 minutes pi-gui tells the user."

### 7. The standing instructions

- `lead.md`: a new section `## Silence checks` before `## Decisions you make`.
- `workflow-agent-prompt.ts`: the same section before `## Staying in scope`.

Text, with "a worker or helper" for the lead and "a subtask" for the workflow thread:

> - A message that starts with "[Silence check]" says that <a worker or helper / a subtask> has written nothing for 45 minutes. It may be a false alarm. Do not take it at face value: read the threads it names with `read_thread`, look at the last step, and judge for yourself. When the work is moving, do nothing and do not report it to the user. When it has stopped, get it going again. Tell the user only when you cannot.

The workflow text is a template string, so it has no backticks around `read_thread`, like the other tool names there.

### 8. The notification

`ThreadNotifier.notifyStalled(work: WatchedWork, silentMs: number, state)`, next to `notifyMerge`. It picks the target itself: `work.recipient`, because a workflow lead is muted. It returns early when the target is viewed or muted, or when `notificationPreferences.backgroundFailure` is false. The title is the target's thread title. The body is `Task stalled: <label> has written nothing for 2 h 15 min.` The phone push goes the same way as every other pick. The notification counts as given even when it is not shown, because the mark is there.

The listener for stalled tasks in `main.ts` stays until the process ends. `stopNotifications` does not remove it. A check can wait for its save when the user quits, and the saved record then says that the notification was given.

### 9. The mark

- `SessionRecord.stalled?: true`, set when the state is published, like `pause`, from `stalledLeads()`. It is on the lead's record only.
- Rust: `Mark::Stalled` after `Mark::UserPaused` in the enum and in `Mark::ALL`, now 13, and `Facts::STALLED = 1 << 15`. `thread_mark` checks it directly after the pause, first own and then nested, and only when the row is not `FINISHED`. TypeScript: the same place in `INDICATORS`, the bit, and `factsOf`.
- It is above "running", because a stuck thread often still shows as running. It rolls up, because a subtask's lead has its row under the workflow thread, which can be collapsed.
- Look: a still 8 px ring in `--status-error`, with the title "Task stalled: no activity". The failed mark is a filled dot, so the two read differently. The same style for `task-pill__status--stalled`.
- `folder_activity` counts `Stalled` as running, so that a collapsed folder keeps its count.
- Phone: `mirror.rs` gets `Mark::Stalled` in the arm that shows no mark. The protocol does not change, and the phone core never sets the fact.

### 10. Test hook

`checkSilence(at)` in `__PI_APP_TEST_HOOKS` calls the store with a given time. Its first call stops the timed checks for that app, so that the real clock and the given one do not mix. A helper in `electron-app.ts` calls it in one-minute steps. Within one test the given time only goes forward, with no gap, because a gap of more than 5 minutes starts the 10-minute pause of Decision 4.

## Risks / Trade-offs

- [False alarms] A test run or a command of more than 45 minutes gives a message. The user accepts this. The recipient checks and does nothing.
- [A lost message] The app can stop between the save and the delivery. Then one message is missing. The second one or the notification still comes.
- [Late after a restart] Work that is already silent is reported up to 10 minutes later than without the pause.
- [A stuck recipient] A message to a recipient whose runtime hangs waits until the runtime answers, or is lost with it. The watch does not wait. The notification still reaches the user.
- [A lost notification] The app can end between the save and the notification. This takes a few milliseconds. The stalled mark is still there after the restart. A phone push can also be lost during a quit, because the phone bridge stops first.
- [A disk that cannot be written] Messages and the notification still go out. A restart before a save works can repeat them.
- [A card that nobody answers] An open card keeps the watch quiet without a limit. That is the confirmed rule.

## Size

The change has 18 scenarios. Four of them are unchanged copies, because OpenSpec needs the whole requirement when its text changes. The 14 new ones cover one rule. The message, the count, the notification and the mark depend on the same record, so a split gives no slice that is useful alone. Keep one change.

## Review bar

The checks prove:

- The selection and the rule together, with a fake clock, on raw app state: node statuses, running and idle threads, a report that is owed, archived threads, the four waits, the count, the notification, the mark, a restart and a sleep. The test replaces only the clock, the two lookups for cards and pauses, the time of the last write, the delivery and the notification.
- That the records survive a restart in the real `silence-watch.json`, and that the count or the mark is in that file at the moment of each message and notification.
- That a delivery that never settles, a file that cannot be read and a save that fails do not stop the watch.
- That the reader finds the last own entry in a real file.
- The text of the message and of both instructions.
- The notification's target, picked from the watched work, and its three exceptions.
- The place of the mark in the order.
- In the running app, for a regular task: a helper in a command that hangs gives the messages, one notification and the mark, and the mark goes away.
- In the running app, for a workflow subtask: an open card on the lead keeps the watch quiet. After the answer, the workflow thread gets the messages and is the target of the one notification, the lead gets no message, and the lead's row gets the mark. The message says when the lead last wrote, so the app found its session file.

The checks leave out:

- Whether a model follows the instructions. Only the text is checked.
- A real 45 minutes, a real sleep of the Mac and the 60-second timer.
- That `app-store.ts` passes the right raw facts: `this.state` as it is, `isPaused` from `threadPauses`, and `load()` before the first state is published. This is read in review. It decides nothing. The open card lookup is proven in the running app.
- That the path lookup in `app-store.ts` uses only the catalog, and that `stopNotifications` in `main.ts` leaves the stalled listener. Both are read in review. The running app proves only that the lookup finds the file.
- The colour and shape of the mark. The implementer looks at a screenshot in light and dark mode.
