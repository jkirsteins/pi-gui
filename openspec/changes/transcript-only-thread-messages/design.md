# Design

## Context

See proposal.md for why. The current state that shapes the approach:

- `deliverBackgroundInstruction` (`apps/desktop/electron/conversation/app-store-composer.ts`) sends a message to a thread without touching its draft. With `threadMessage` details the driver records it as a pi custom message of type `pi-gui.thread-message`, and the timeline draws it as a collapsed row. Without details it is plain user text.
- The workflow owner (`apps/desktop/electron/workflows/app-store-workflows.ts`) and the cut-off notice (`reaskCutOffQuestions` in `apps/desktop/electron/application/app-store.ts`) call it with `alwaysQueue: true` and no details. So their messages are the user's own queued row and bubble.
- `ThreadMessageDetails` (`packages/session-driver/src/thread-message.ts`) knows only thread senders: `senderWorkspaceId`, `senderSessionId` and `project` are required, and `readThreadMessageDetails` drops anything else.
- A message to a running thread goes on the queue. The driver (`session-supervisor.ts`) keeps the queue in `record.queuedMessages` and mirrors it into pi's own queue. Main keeps a copy in `queuedComposerMessagesBySession`. The window's queued list comes from `resolveQueuedComposerMessages`, which already lists only `followUp` messages. Steer messages never show there.
- `send_message_to_thread` queues as `followUp`, or as `steer` with `urgent: true`. Run-ended notices queue as `followUp`.
- The queue lives only in memory (driver process and main). It is not saved. After a crash or Restart pi, `onProcessLost` in `app-store.ts` calls `moveQueuedMessagesToDraft`, which moves every queued message into the composer. A normal quit drops the queue.
- Stop (`cancelCurrentRun` in the driver) clears pi's queue and `record.queuedMessages`. Queued thread messages are dropped.
- The interrupted note after a crash is held in the router (`family.interrupted` in `apps/desktop/electron/runtime/runtime-families.ts`) and saved by `run()` before the thread's first request in the new process. That is the precedent for holding something across a crash without starting a process.
- The lifecycle plugin assigns a thread's role on pi's `input` event (`plugins/lifecycle/extensions/lifecycle.ts`, `pi.on("input", ...)` -> `assignRole`). pi raises `input` only for a typed prompt (`_runInputHandlers` in pi's `agent-session.js`), never for a custom message that starts a run.

## Goals / Non-Goals

**Goals:**

- One rule for every thread message, from a thread or from pi-gui: transcript only, steer a running thread, never into the composer.
- The four app-sent messages carry an app sender the app recorded.

**Non-Goals:**

- Scheduled task instructions and the `create_child_thread` brief stay user messages.
- No indicator for a steered message that pi has not taken yet. It shows in the transcript once pi hands it to the model.
- Held messages do not survive quitting pi-gui. Today's queue does not either.
- No migration of old transcripts. Old workflow messages stay user bubbles.

## Spikes

All spikes ran in `/tmp/spike-nextturn/spike.mjs` against the primary checkout's built driver (`packages/pi-sdk-driver/dist`) and pi 1.8.0 (`@earendil-works/pi-coding-agent`), with a fake model. Nothing in the worktree was used or changed.

1. **pi holds a custom message for the next run.** `session.sendCustomMessage({ customType: "pi-gui.thread-message", content: "HELD MESSAGE 1", display: true, details }, { deliverAs: "nextTurn" })` on an idle session, then `session.clearQueue()`. Result: `session.messages` stayed empty and the session file did not contain the text. Then `driver.sendUserMessage(ref, { text: "user next" })`. Result: the model's request was `[system, user "user next", user "HELD MESSAGE 1"]`. The driver emitted `transcriptItemAppended` for it, and the session file got a `custom_message` entry with the full details. So a held message is invisible and unsaved until the next run, then reaches the model after that run's first message and shows in the transcript.
2. **Stop keeps it.** A run was started on "long run" with the model held, a nextTurn thread message was added during the run, and `driver.cancelCurrentRun(ref)` stopped it. Result: no request carried the held message during the stopped run. The next `sendUserMessage("after stop")` sent `[..., user "after stop", user "HELD MESSAGE 2"]`. So `clearQueue()` and `abort()` do not drop nextTurn messages (pi source agrees: they touch only `_steeringMessages` and `_followUpMessages`; `_pendingNextTurnMessages` is cleared only in `_prepareRun`).
3. **A run started by a thread message also carries it.** A nextTurn message, then `sendUserMessage({ text: "THREAD STARTER", threadMessage })`. Result: `[user "THREAD STARTER", user "HELD MESSAGE 3"]`. pi's `_prepareRun` adds pending nextTurn messages for both user and custom starts.
4. **The details survive reopening.** The session was closed and its transcript read by a new driver. Result: all four custom items came back with `threadMessage.id` set (`held-1`, `held-2`, `starter`, `held-3`).
5. **A reload keeps the same pi session.** Code read: the driver's `runReload` calls `session.reload()` on the same `AgentSession`, and `_pendingNextTurnMessages` is not reset there.
6. **No input event for a custom start.** Code read of pi 1.8.0: `sendCustomMessage` with `triggerTurn` calls `_startRun({ messageType: "custom" })`. Only the prompt path calls `_runInputHandlers`. `before_agent_start` fires for both, with `messageType: "custom"` and `message` for a custom start (`BeforeAgentStartCustomEvent` in `dist/core/extensions/types.d.ts`). So a lead whose brief is a thread message gets no `input` event, and the lifecycle must assign its role in `before_agent_start` (D9).
7. **Steer messages are already hidden from the queued list.** Code read: `resolveQueuedComposerMessages` in `app-store.ts` keeps only `mode === "followUp"`.
8. **Cut-off detection is not affected.** Code read: `reaskCutOffQuestions` runs once at launch on marks that were cleared before it runs, and `stillWanted` is checked before the notice is queued. `cutOffQuestions` counts only user messages as answers, and a thread message has never counted. So the notice no longer being a user message changes nothing.

## Decisions

### D1. App senders in the details

In `packages/session-driver/src/thread-message.ts`:

```ts
export type AppSender =
  | { readonly kind: "workflow"; readonly parentTask: string; readonly subtask?: string }
  | { readonly kind: "pi-gui" };

export interface ThreadMessageDetails {
  readonly id: string;
  readonly kind: "message" | "run-ended";
  /** The thread behind the message: both set or both absent. Absent only with appSender. */
  readonly senderWorkspaceId?: string;
  readonly senderSessionId?: string;
  /** Set for a message from a thread. */
  readonly project?: string;
  readonly title?: string;
  readonly status?: string;
  /** Set when pi-gui sent the message itself. */
  readonly appSender?: AppSender;
}
```

`readThreadMessageDetails` accepts a record when `id` is non-empty, `kind` is valid, and either:

- `appSender` is `{ kind: "pi-gui" }` or `{ kind: "workflow", parentTask: <non-empty>, subtask?: <non-empty> }`, and `senderWorkspaceId` and `senderSessionId` are both non-empty strings or both absent; or
- `appSender` is absent and `senderWorkspaceId`, `senderSessionId` and `project` are non-empty (today's rule).

It returns only the known fields. Export `AppSender` from `packages/session-driver/src/index.ts`. Alternative considered: a second custom type for app messages. Rejected: the driver, the timeline and the turn rules all key on `pi-gui.thread-message`, and one type keeps one path.

### D2. Labels and the open button

In `apps/desktop/contracts/thread-message.ts`:

- Add `senderThreadId(details): string | undefined`: `${senderWorkspaceId}:${senderSessionId}` when both are set.
- `summarizeThreadMessage`: when `appSender` is set, `sender` is `From epic workflow ${parentTask}, subtask ${subtask}`, `From epic workflow ${parentTask}` (no subtask) or `From pi-gui`. Otherwise as today.
- `threadMessageBody`: when `appSender` is set, return `text` unchanged (no origin header).

`thread-message-row.tsx` and `timeline-item.tsx` use `senderThreadId`. The row is openable only when the id is defined and `openableThreadIds` has it. Otherwise the header is plain text.

### D3. Every thread message steers

- `deliverBackgroundInstruction`: remove the `deliverAs` option. A queued message gets mode `"steer"` when `threadMessage` is set, else `"followUp"`. The idle path does not change: a thread message to an idle thread still starts a run with `sendUserMessage({ threadMessage })`.
- Orchestration: drop `deliverAs` from the host's `deliverBackgroundInstruction` options type and from `sendMessageToThreadToolResult`. Remove `urgent` from the input types in `app-store-orchestration.ts`, `orchestration-runtime.ts` and `app-store.ts` (`sendMessageToThread`), from the tool's `parameters`, from its `promptGuidelines` line and from `execute`. Run-ended notices go through the same path and steer too.

### D4. The queued list never shows a thread message

- `resolveQueuedComposerMessages` keeps `message.mode === "followUp" && !message.threadMessage`. Thread messages are always steer after D3; the explicit check makes the rule not depend on the mode.
- `queued-composer-messages.tsx`: remove the thread-message branch (the `summarizeThreadMessage` line, the `queued-composer-message--thread` class and the Edit-hiding condition for thread messages). Remove the `.queued-composer-message--thread` CSS rules.

### D5. Workflow messages carry their sender

In `app-store-workflows.ts`:

```ts
export interface WorkflowSender {
  readonly appSender: AppSender;
  /** The thread behind the message, when one exists. */
  readonly thread?: SessionRef;
}
// WorkflowOwnerHost:
deliver(ref: SessionRef, text: string, sender: WorkflowSender): Promise<unknown>;
```

- `send(ref, text, sender)` passes it on.
- `relayQuestions`: `{ appSender: { kind: "workflow", parentTask: workflow.parentTask, subtask: node.taskId }, thread: lead }`.
- `tell`: same app sender with `subtask: node.taskId`, and `thread: leadRef(node)` when the node has a lead.
- The brief in `startLeads`: `{ appSender: { kind: "workflow", parentTask: workflow.parentTask }, thread: threadOf(workflow) }`.
- `questionNotice` puts `Question: ${heading}` first, then `Subtask ${node.taskId} (${node.title}) of the epic workflow for ${workflow.parentTask} asks this with ask_user. Its lead waits for the answer.`, then the context, options, question id and instruction lines as today.

In `createWorkflowOwner`'s wiring in `app-store.ts`:

```ts
deliver: (ref, text, sender) =>
  this.conversationOwner.deliverBackgroundInstruction(ref, text, {
    alwaysQueue: true,
    threadMessage: {
      id: randomUUID(),
      kind: "message",
      appSender: sender.appSender,
      ...(sender.thread
        ? { senderWorkspaceId: sender.thread.workspaceId, senderSessionId: sender.thread.sessionId }
        : {}),
    },
  }),
```

### D6. The cut-off notice comes from pi-gui

`reaskCutOffQuestions` adds `threadMessage: { id: randomUUID(), kind: "message", appSender: { kind: "pi-gui" } }` to its `deliverBackgroundInstruction` options. The text does not change. Spike 8 shows nothing else needs to change.

### D7. A crash holds thread messages for the next run

- `moveQueuedMessagesToDraft` in `app-store.ts` splits the mirror. Messages without `threadMessage` go into the draft exactly as today. If any messages have `threadMessage`, it calls `this.runtimeRouter.holdThreadMessages(sessionRef, toSessionQueuedMessages(threadMessages))`. Then it clears the mirror and the edit state as today.
- `RuntimeRouter` (`runtime-families.ts`): add `holdThreadMessages(ref, messages)`. It appends to `family.held: Map<string, { ref: SessionRef; messages: SessionQueuedMessage[] }>` of the ref's family. It starts nothing.
- In `run()`, right after the interrupted-note line: `if (ref && key && family.held.has(key)) await this.handOverHeld(family, instance, ref);`. `handOverHeld` works like `saveNote`: one hand-over per thread and process at a time (`instance.heldHandOvers`), a request `"holdThreadMessagesForNextRun"` with `[ref, messages]`, and on success it removes the handed messages from `family.held`. A `RuntimeExitedError` keeps them for the next process. Any other error is logged and the handed messages are dropped, as a failed note is.
- Driver: `SessionSupervisor.holdThreadMessagesForNextRun(sessionRef, messages)` opens the record, and for each message with `threadMessage` calls `session.sendCustomMessage(threadCustomMessage(message.text, message.threadMessage), { deliverAs: "nextTurn" })`. Add the passthrough to `PiSdkDriver` and the name to `SESSION_METHODS` in `process/protocol.ts`.

The note is saved first, then the held messages are handed over, then the request runs. pi adds them to the thread's next run after its first message (spike 1), whatever starts that run (spike 3). Alternative considered: append them to the transcript at once with `appendThreadNote`-style `triggerTurn: false`. Rejected: the user asked that they stay out of sight until the next run, and appending needs a process, which a crash must not start.

### D8. Stop holds thread messages for the next run

In `SessionSupervisor`, add `private async holdUnstartedThreadMessages(record, session)`: for each message in `record.queuedMessages` that has `threadMessage` and is not in `record.startedQueuedMessageIds`, call `session.sendCustomMessage(threadCustomMessage(text, details), { deliverAs: "nextTurn" })`.

In `cancelCurrentRun`, after `record.session?.clearQueue()`, call it before `record.queuedMessages = []`. Replace the later `this.changeQueue(record, () => { record.queuedMessages = []; })` with a `queueStep` that calls `holdUnstartedThreadMessages(record, session)`, then sets `record.queuedMessages = []` and calls `session.clearQueue()`. So a queue change already on its way when Stop lands is held too, not dropped. When pi later starts the message, `takeStartedThreadMessage` finds no queued entry, so no `queuedMessageStarted` is sent, and the driver's `message_end` handler adds the transcript item (spike 1).

### D9. A lead started by a thread message still leads

In the lifecycle plugin's `before_agent_start` handler, right after `if (!place) return;`:

```ts
if (event.messageType === "custom" && event.message.customType === "pi-gui.thread-message")
  await assignRole(ctx, place, firstUserText(ctx) ?? customMessageText(event.message.content));
```

`customMessageText` returns a string content as is, or joins the `text` parts of an array. `assignRole` already returns early for a thread that has a role. The text is the same input the `input` handler would pass, so a lead gets the lead role and its task state at `discuss`, as with a typed brief. Only thread messages are covered, so other custom starts (merge-approved, notes) keep today's behaviour.

## Risks / Trade-offs

- [A steered message is invisible while the running thread sits in a long tool call, for example while the workflow thread waits on its own question card.] -> Accepted by the user's decision that thread messages show only in the transcript. It shows once pi hands it over.
- [A held message is lost if the new process crashes again after the hand-over and before the next run, or if pi-gui quits first.] -> Accepted. The same holds for the queue today on quit. The router keeps the messages until a process confirms the hand-over.
- [A non-exit error during the hand-over drops the held messages.] -> Logged, like a failed interrupted note.
- [Leads that get their brief before this change, in sessions already started, are not affected.] -> None needed; the role is saved in the session.

## Review bar

The checks prove:

- the app sender labels, the sender thread id and the details round trip (unit, `thread-message.spec.ts`);
- a `send_message_to_thread` message never shows in the queued list or the composer, and shows as its row after delivery (e2e, same-project threads);
- a message to a running thread reaches its next model call before its run ends, and the tool has no `urgent` option (e2e, stop-child-thread; unit, tool-input-validation);
- the brief, the question and the ended notice show as rows with the right sender, no bubble, no queued row, and the open button goes to the right thread (e2e, epic-workflow); `answer_subtask_question` still works with the relayed question (same e2e);
- the senders recorded for every ended notice, including a subtask with no lead, and for the brief (unit, workflow-runner);
- the cut-off notice shows as a row "From pi-gui" with no open button and no bubble, and still reaches the model (e2e, reask-after-restart);
- after a crash, and after Restart pi, a thread message is not in the composer or the queue, is not sent on its own, and goes with the next run (e2e, runtime-process, one test each);
- a run-ended notice steers a running parent: it reaches the parent's first model request after its current tool call, not only after the run's final reply (e2e, child-completion-notice);
- after Stop a thread message is not dropped, starts nothing, and goes with the next run (driver test), also when the process crashes before that run (e2e, runtime-process);
- a thread message goes to pi once: two overlapping Stops, and a hand-over of a message the session already has, add no copy (driver tests, review fix round 1);
- a thread message steers past a queued user shell command, whatever the queue order (driver test, review fix round 2; e2e, runtime-process, review fix round 1), and a follow-up that Restart pi cut off goes back to the composer together with the queue the crash handler moved there (e2e, runtime-process, review fix rounds 1 and 2);
- a held thread message stays reported to main until pi has saved it (driver test, review fix round 2);
- a thread started by a thread message becomes the lead (plugin test);
- a person's own message is still a bubble and a queued row with Edit (existing scenario "A person's own message that starts with the origin line stays a bubble", unchanged).

They leave out, as accepted risks:

- A second crash after the hand-over and before the next run. Since review fix round 1 the same held mirror covers it (D11), but no test checks it. The hand-over's non-exit error branch.
- A queue change that is already on its way when Stop lands (the second hold in D8). It uses the same take-then-hold step as the first hold (D10).
- The styling of the rows and the removed queued-row CSS.
- A thread message that reaches the router after the family's process is already blocked. The request cannot reach a blocked process, so `send_message_to_thread` fails once Restart pi ends it, and nothing is held. The Restart pi scenario queues the message before the block.

## Size

The change has 16 new or changed scenarios (more than 12), plus unchanged copies inside MODIFIED blocks. We keep it as one change:

- It applies one rule ("a thread message shows only in the transcript and steers") across eight capabilities. Shipping part of it would leave some thread messages editable in the composer and others not, which is the confusion the task removes.
- The app-sender model (D1, D2) is needed by all four app-sent messages, and hiding thread messages from the queue (D4) is only safe together with steering (D3) and holding (D7, D8), or they would vanish.
- If the lead wants smaller pull requests, the shippable split is: (1) D1-D6 and D9, the senders, steering and transcript-only rule; (2) D7-D8, holding across a crash and Stop. Slice 1 alone would let a crash move a thread message into the composer, which breaks the new rule, so we recommend one pull request with ordered commits instead.

## Decisions confirmed by the user

- Stop holds a thread message for the next run, like a crash (D8).
- Run-ended notices steer a running parent at once (D3).

## Review fix round 1

The reviewer of PR #142 (commit 5fb8cd15) raised 5 blocking findings. Each one reproduced with the reviewer's scripts (2 driver tests, 4 Electron tests, all failing on 5fb8cd15), and each is on lines this pull request changed. All 5 are accepted under rule 1 (demonstrated defect). The tasks are in `tasks.md`, section "Review fix round 1". These decisions extend D7 and D8.

### D10. One hold step, taken synchronously and once per id (findings 2 and 3)

The driver gets one private helper, `holdForNextRun(record, session, messages)`, used by Stop (both holds in `cancelCurrentRun`) and by the crash hand-over (`holdThreadMessagesForNextRun`). For each thread message it skips the message when its id is already in `record.heldThreadMessages`, or when the session's entries already hold a `pi-gui.thread-message` custom message with that id. Otherwise it adds the message to `record.heldThreadMessages` before any await, then hands it to pi with `deliverAs: "nextTurn"`.

Stop takes the unstarted thread messages out of `record.queuedMessages` and sets the queue to `[]` in the same synchronous step, before it awaits the hold. A second Stop then finds nothing to hold. The check against the session's entries covers the stale main mirror (finding 2). The new process opens the session file, which already holds the message pi took before the crash, so the hand-over skips it.

### D11. Held messages are reported to main (finding 4)

After Stop, pi was the only holder of a held message, so a crash of that process lost it. Now the driver keeps `record.heldThreadMessages` and reports it in every snapshot as `heldThreadMessages`, next to `queuedMessages`. When pi starts a held message (`message_start` of a custom message with that id), the driver removes it from the list and emits `sessionUpdated`. Main keeps a mirror, `heldThreadMessagesBySession`. When a process is lost, main hands its held mirror plus its queued thread messages to the router, as one list without duplicate ids. D10 drops any message the new process already has. The same mirror also carries messages that a crash hand-over held, so a second crash keeps them too.

### D12. A thread message steers past a queued shell command (finding 5)

`deliverBackgroundInstruction` puts a new thread message right before the first queued message that is a shell command, instead of at the end. A shell command runs only after the turn, and the driver hands pi only what comes before the first shell command. So a steer queued behind one would wait for the turn to end. The user's own queued messages keep their order.

### D13. Only the send that started the cut-off run skips the hand-back (finding 1)

The `interruptedRuns` mark from 5fb8cd15 is right only for a submit whose own prompt started the run that the lost process cut off. A submit that queued a follow-up, or one whose queue write never reached the process, must hand its text back as before. `submitComposerToSession` records `sentAsPrompt` when it sends the message as a new prompt, and its catch skips the hand-back only when `sentAsPrompt` is true and the mark was set.

## Review fix round 2

The reviewer checked fix round 1 at 7fb538dd. Findings 1 to 4 are fixed. Finding 5 stays open, and the reviewer raised two new findings on lines that round 1 changed. All three reproduce: the Electron tests in `review-round2.spec.ts` fail, and so does the driver test "a queued user shell command does not block thread steering" in `review-repros.mts`. All three are accepted under rule 1 (demonstrated defect). The tasks are in `tasks.md`, section "Review fix round 2". These decisions replace D11's removal step and D12, and extend D13.

The R1.10 claim was wrong: main does send the order [shell, thread message]. The user can edit a queued follow-up in place into a `!` command after a thread message was queued behind it.

### D14. The driver keeps thread messages ahead of the first shell command (finding 5, replaces D12)

The driver owns the rule. It does not depend on the order main sends. A module function `threadMessagesBeforeShell(messages)` finds the first message that is a shell command and is not a thread message. When there is none, it returns the list as is. Otherwise it keeps everything before that message, then the thread messages that come after it, in their order, then the other messages that come after it, in their order. The driver applies it each time it sets `record.queuedMessages` from new input: in `replaceQueuedMessages`, and where a queued send appends its entry. `heldByPi` finds the first shell command only among messages that are not thread messages. So no thread message is ever behind the cut, and the prefix rule of `heldByPi` and `forgetDeliveredQueuedMessages` still holds. Main's insertion from D12 in `deliverBackgroundInstruction` is removed, because the driver now covers every path. Main's mirror takes the driver's order from the next snapshot, and the queued list never shows thread messages, so the user sees no change.

### D15. A refused message is added to the draft, not put in its place (finding 6, extends D13)

When a submit fails and its text goes back to the composer, the text is added after the current draft, with a blank line between them, instead of replacing it. The draft already holds the user's queued messages, which the crash handler moved there. The text is put in on its own when the draft is empty or already equals the submitted text, which happens when the submit failed before it cleared the draft. The order of the two parts depends on which runs first, the crash handler or the catch. Both parts are kept, each once.

### D16. A held message leaves the report only once pi has saved it (finding 7, replaces D11's removal step)

pi announces a message to listeners on `message_start` and saves its entry only after the `message_end` hooks have run. So D11's removal on `message_start` dropped the message from main's mirror while pi had neither saved it nor sent it to the model. The removal on `message_start` goes. Instead, the reported list is computed when a snapshot is sent: `heldThreadMessages` minus the messages whose id the session's entries already hold (`sessionHasThreadMessage`, from D10). The driver also prunes `record.heldThreadMessages` the same way at that moment. A snapshot event is sent from the driver's event queue, after the synchronous code in which pi saves the entry, so the `sessionUpdated` that `message_end` already emits carries the pruned list. If pi never saves the message, main keeps it, and D10 drops it at a hand-over once the session has it.


## Review fix round 3

The reviewer checked fix round 2 at 3ae1ea24. All 3 of its findings are fixed. One new finding is on a line that D15 changed, and it reproduces: `review-final-round.spec.ts` "Restart pi preserves two separate follow-ups with identical text" fails, with one copy in the draft instead of two. It is accepted under rule 1 (demonstrated defect). The task is in `tasks.md`, section "Review fix round 3". D17 replaces the text comparison in D15.

### D17. The hand-back depends on whether the submit cleared its own draft

D15 decided by comparing texts: when the draft already equalled the submitted text, it took that as "this submit never cleared its draft". A queued message that the crash handler moved back can have the same text, so one of two separate submissions was lost. Now the submit records what it did itself. `submitComposerToSession` keeps `draftCleared`. It becomes true at the moment the submit removes its text from the draft: in `queueForRunningTurn` right after its `composerDraftsBySession.delete(key)`, and in `sendMessageToSession` right after that function's own delete, reported through a new callback option `onDraftCleared`. The catch then does this:

- `draftCleared` is true: the submitted text is no longer in the draft, so the catch adds it after the current draft with a blank line between them, or puts it in on its own when the draft is empty. Whatever the draft holds, such as queued messages a lost process moved back, stays.
- `draftCleared` is false: the submit failed before it took its text out, so the catch sets the draft to the submitted text, as it did before this change.

Accepted risk: a submit that fails before it clears its draft, at the same moment a lost process moves an accepted queue into that draft, still replaces the moved text. This happens only when the process is lost while the submit waits to start (in `ensureSessionReady`, or behind an earlier queue write), and the behaviour is the same as before this change.
