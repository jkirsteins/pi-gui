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
| Does delivery wait for the recipient's run? | No. `deliverBackgroundInstruction` with `alwaysQueue` returns once the message is queued. The workflow owner already uses it this way. It does not touch the draft. | Read |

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
  watched(): readonly WatchedWork[];
  lastOwnWrite(ref: SessionRef): Promise<number | undefined>;
  read(): Promise<readonly SilenceRecord[]>;
  save(records: readonly SilenceRecord[]): Promise<void>;
  deliver(ref: SessionRef, text: string): Promise<unknown>;
  notifyStalled(work: WatchedWork, silentMs: number): void;
  changed(): void;
}
```

`check()` takes `now` once, at its start, and does this for each watched piece of work:

1. No record: add `{ from: now, sent: 0 }`.
2. `waiting`: replace the record with `{ from: now, waiting: true, sent: 0 }`, unless it is waiting already.
3. The record waits but the work does not: replace it with `{ from: now, sent: 0 }`.
4. `last` is the newest `lastOwnWrite` of the threads. When `sentAt` is set and `last > sentAt`: replace the record with `{ from: last, sent: 0 }`.
5. `silentSince` is the later of `from` and `last`. `due` is the later of `silentSince` and `sentAt`, plus `SILENCE_MS` (45 minutes). When `now < due` or the record is stalled: done.
6. `sent < 2`: set `sent + 1` and `sentAt: now`, save, then deliver. Log a failed delivery and do not try again.
7. `sent === 2`: set `stalled: true`, save, then `notifyStalled`.

Records of work that is no longer watched are dropped. The file is written only when a record changes, so it is not written every minute. `changed()` runs when the set of stalled leads changes. A second `check()` does nothing while one is running.

*Rejected:* a timer per thread. It needs its own restart logic. *Rejected:* a field on `noticeDue` and one on the workflow record. The same count would then live in two places.

### 2. What is watched (host wiring in `app-store.ts`)

- **Subtask.** Each node with the status "running" and a `lead`, in a workflow whose thread is not archived. The threads are `taskThreadsOf(state, lead)`, without archived ones. The recipient is the workflow thread.
- **Regular.** Each entry of `taskThreadsOf` with a role other than "lead", when `workflowLeadOf(workflows, lead)` is undefined and neither the lead nor the thread is archived. The thread must have the status "running", or its orchestration child record must have `noticeDue`. The recipient is the lead. This covers the helpers of a workflow thread that runs in a task worktree.
- **`waiting`.** For any of the piece's threads: `pendingDialogs` is not empty, `state.mcpWaitsBySession` has an entry, or `threadPauses.isPaused(ref)`. Or a merge queue lane has an entry for `lead` whose step is not "fixing".

A thread that waits for a turn slot or for a provider limit is not in this list, because the confirmed rule names only the four waits. The recipient then sees the reason and does nothing.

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

`ThreadNotifier.notifyStalled(target, body, state)`, next to `notifyMerge`. It returns early when the target is viewed or muted, or when `notificationPreferences.backgroundFailure` is false. The title is the target's thread title. The body is `Task stalled: <label> has written nothing for 2 h 15 min.` The target is `work.recipient`, because a workflow lead is muted. The phone push goes the same way as every other pick. The notification counts as given even when it is not shown, because the mark is there.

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
- [A stuck recipient] A message to a recipient that hangs waits in its queue. The notification still reaches the user.
- [A card that nobody answers] An open card keeps the watch quiet without a limit. That is the confirmed rule.

## Size

The change has 17 scenarios. Four of them are unchanged copies, because OpenSpec needs the whole requirement when its text changes. The 13 new ones cover one rule. The message, the count, the notification and the mark depend on the same record, so a split gives no slice that is useful alone. Keep one change.

## Review bar

The checks prove:

- The rule, with a fake clock and a fake host: what is watched, what counts as silence, the four waits, the count, the notification, the mark, a restart and a sleep.
- That the reader finds the last own entry in a real file.
- The text of the message and of both instructions.
- The notification's target and its three exceptions.
- The place of the mark in the order.
- In the running app, for a regular task: a helper in a command that hangs gives the messages, one notification and the mark, and the mark goes away.
- In the running app, for a workflow subtask: an open card on the lead keeps the watch quiet. After the answer, the workflow thread gets the messages and is the target of the one notification, the lead gets no message, and the lead's row gets the mark.

The checks leave out:

- Whether a model follows the instructions. Only the text is checked.
- A real 45 minutes, a real sleep of the Mac and the 60-second timer.
- An MCP sign-in, a pause and the merge queue in the running app. The unit tests cover the rule. The host wiring for these three waits is read in review.
- A worker or helper inside a workflow subtask in the running app. The unit tests cover the group.
- The colour and shape of the mark. The implementer looks at a screenshot in light and dark mode.
