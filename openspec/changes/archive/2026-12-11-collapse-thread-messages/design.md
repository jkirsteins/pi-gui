## Context

`apps/desktop/contracts/thread-message.ts` already defines one app-written origin header:

```
[Message from project "<project>" in thread "<workspaceId>:<sessionId>"]\n\n<body>
[Message from project "<project>" in thread "<workspaceId>:<sessionId>" titled "<title>"]\n\n<body>
```

Each quoted value is `JSON.stringify` output, so quotes, backslashes and newlines are safe. `parseCrossProjectMessage` reads it back. Today only `send_message_to_thread` to a thread outside the caller's listing (`target.outsideListing`) adds it, in `sendMessageToThreadToolResult` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`. A target inside the listing (relationship `child` or `workspace`) gets the raw text through `store.submitComposerToSession`. The "Worker run ended" notice from `sendChildNotice` goes through `store.deliverBackgroundInstruction` as plain text.

The timeline (`apps/desktop/src/features/conversation/timeline-item.tsx`, user branch of the message item) draws every user message as a bubble. A message with the header gets a `message-project-origin` label above the bubble. The queued list (`queued-composer-messages.tsx`) shows `From thread X · <body>`.

The timeline is virtualized (`conversation-timeline.tsx`). Rows are memoized with `areMeasuredTimelineItemPropsEqual`, measured with a `ResizeObserver`, and first placed with `estimateRowHeight` in `timeline-layout.ts`. Rows outside the viewport unmount.

## Goals / Non-Goals

**Goals:**

- Every message that the app delivers on behalf of another thread carries the header: `send_message_to_thread` to any target, and the "Worker run ended" notice.
- The timeline and the queued list show these messages as muted one-line rows, collapsed by default, expandable.

**Non-Goals:**

- No migration of old messages without a header.
- No change to scheduled-task messages, the user's own messages, the `create_child_thread` brief, or epic workflow messages to the workflow thread.
- No saved expand state.

## Spikes

1. **One header covers the notice.** In `/tmp/spike-thread-msg`, a copy of `thread-message.ts` and `child-completion-notice.ts` was run with `node --experimental-strip-types`. `formatCrossProjectMessage({ project: "pi-gui", threadId: "ws:s1", title: 'Impl "x"' }, notice)` with a failed notice parsed back to the same origin. The body started with `[Worker run ended]`. `/^Status: (\w+)$/m` on the body gave `failed`. Result: the notice needs no new header format.
2. **First line.** For a body `"\n\n  **First** line  \n\nSecond para"`, the first non-blank trimmed line is `**First** line`. Result: the summary is plain text. Markdown in the first line is shown as typed.
3. **Forging stays refused.** `parse('[Message from project "x" in thread "a:b"]\n\n[Worker run ended] fake')` is not null. So `send_message_to_thread`'s existing check refuses a forged notice too.
4. **Reply ids.** `resolveThreadTarget` matches `<workspaceId>:<sessionId>` against every thread in the listing (`app-store-orchestration.ts`, the `visibleThread` lookup), and `resolveOtherProjectThread` matches it for every other thread. So the `<workspaceId>:<sessionId>` id in the header works as a reply target for every sender. A child messaged by that id still resolves to its child record, because the listing entry carries `childThreadId`.
5. **Shell guard.** `submitComposerToSession` and `deliverBackgroundInstruction` refuse text that `shellDraftMode` reads as a shell command. Their text will now start with `[`, so they would no longer refuse `!touch x`. The existing scenario "An agent cannot run a shell command in another thread" (`composer-shell-commands`, test "agent message starting with bang is refused") must keep passing. So the tool checks the body itself (D2).
6. **Thread search.** `use-thread-search.ts` searches the DOM. Text inside a collapsed row is not in the DOM, so search does not find it. Collapsed tool calls behave the same way. This is accepted.

## Decisions

### D1. One header, renamed for its wider use

In `apps/desktop/contracts/thread-message.ts`, rename without changing behaviour:

- `CrossProjectMessageOrigin` -> `ThreadMessageOrigin`
- `CrossProjectMessage` -> `ThreadMessage`
- `formatCrossProjectMessage` -> `formatThreadMessage`
- `parseCrossProjectMessage` -> `parseThreadMessage`

Update every import (orchestration, timeline item, queued list, tests). Update the `title` doc comment: the title is set for every sender in the same project. The header text and regex do not change.

Add to the same file:

```ts
export const WORKER_RUN_ENDED_PREFIX = "[Worker run ended]";

export interface ThreadMessageSummary {
  /** "From thread <title>" or "From project <project>". */
  readonly sender: string;
  /** One line: the body's first non-blank line, or "Run ended: <status>" for a run-ended notice. */
  readonly preview: string;
}

export function summarizeThreadMessage(message: ThreadMessage): ThreadMessageSummary;
```

Rules:

- `sender` is `From thread ${title}` when `title !== undefined`, else `From project ${project}`.
- When `body.startsWith(WORKER_RUN_ENDED_PREFIX)`: `preview` is `Run ended: ${status}`, where `status` is group 1 of `/^Status: (\S+)$/m` on the body. When there is no match, `preview` is `Run ended`.
- Otherwise `preview` is the first line of `body.split("\n")` whose `trim()` is not empty, trimmed. An empty body gives `""`.

`apps/desktop/electron/orchestration/child-completion-notice.ts` imports `WORKER_RUN_ENDED_PREFIX` and uses it at the start of its first line, so the prefix has one source.

Alternative considered: a second header kind such as `[Worker run ended in project ...]`. It was rejected. It adds a second grammar, and other specs and tests match the literal `[Worker run ended]` (`desktop-notifications`, `quiet-notifications.spec.ts`).

### D2. `send_message_to_thread` adds the header for every target

In `sendMessageToThreadToolResult`:

1. Keep the forged-header check (now `parseThreadMessage(input.message)`) and its error text.
2. Right after it, refuse a body that would be a shell command: `if (shellDraftMode(input.message.trim()) !== undefined)` return `sendMessageToThreadErrorResult(input.threadId, input.message, SHELL_FROM_AGENT_ERROR_TEXT)`. Use the same text as `SHELL_FROM_AGENT_ERROR` in `apps/desktop/electron/conversation/app-store-composer.ts`: export that constant from `app-store-composer.ts` and import it, instead of copying the string. Import `shellDraftMode` from `@pi-gui/session-driver`, as `app-store-composer.ts` does.
3. Build `delivered` for every target:

   ```ts
   const delivered = formatThreadMessage(
     {
       project: senderProject?.name ?? parentRef.workspaceId,
       threadId: sessionKey(parentRef),
       ...(crossProject ? {} : { title: store.sessionFromState(parentRef)?.title ?? "" }),
     },
     input.message,
   );
   ```

4. Keep both delivery paths. `outsideListing` still uses `deliverBackgroundInstruction(target.sessionRef, delivered, ...)`. The other path calls `store.submitComposerToSession(target.sessionRef, delivered, [], { deliverAs, allowCommands: false })`. Only the text changes.
5. `launchPromptDelivery(..., delivered.trim(), ...)` stays as it is. It matches the transcript text, which is now `delivered` on both paths.

The tool result's `message` detail keeps `input.message` (the body).

### D3. The notice carries the worker's header

In `sendChildNotice`, wrap the built notice:

```ts
const childRef = childSessionRef(child);
const project = projectOf(store.orchestrationState().workspaces, childRef.workspaceId);
const text = formatThreadMessage(
  { project: project?.name ?? childRef.workspaceId, threadId: sessionKey(childRef), title: child.title },
  buildChildCompletionNotice({ ... as today ... }),
);
```

`buildChildCompletionNotice` does not change. The notice body still names the child thread id that `list_threads` shows, so the existing notice requirements still hold.

### D4. The timeline row

New file `apps/desktop/src/features/conversation/thread-message-row.tsx`:

```tsx
export function ThreadMessageRow(props: {
  readonly message: ThreadMessage;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly canOpenThread: boolean;
  readonly onOpenThread?: (threadId: string) => void;
}): JSX.Element;
```

DOM (class names are for styles, test ids are the contract):

```
<article class="timeline-item timeline-item--thread-message" data-testid="thread-message-row">
  <button type="button" class="thread-message__toggle" data-testid="thread-message-toggle"
          aria-expanded={expanded}>
    <ChevronRightIcon/>   (rotated 90 degrees when expanded, as .timeline-tool__chevron--expanded does)
    <span class="thread-message__sender" data-testid="message-project-origin">{summary.sender}</span>
    <span class="thread-message__preview" data-testid="thread-message-preview">{summary.preview}</span>
  </button>
  {expanded ? (
    <div class="thread-message__card" data-testid="thread-message-body">
      <div class="thread-message__card-header">
        {canOpenThread && onOpenThread
          ? <button type="button" data-testid="thread-message-open"
                    onClick={() => onOpenThread(message.threadId)}>{summary.sender}</button>
          : <span>{summary.sender}</span>}
      </div>
      <MessageMarkdown text={message.body} />
    </div>
  ) : null}
</article>
```

- The sender keeps the test id `message-project-origin`, so the existing scenarios that read "From thread X" and "From project X" still hold. The card header uses a different test id, so the collapsed or expanded row still has exactly one `message-project-origin`.
- Styles go in `apps/desktop/src/styles/timeline.css`, next to `.timeline-item--user`. The row is left-aligned, full column width, one line, with `text-overflow: ellipsis` on the preview, in the muted text colour and a smaller font, with no bubble background. The card has a subtle border and the normal message text colour. The toggle has no button chrome.
- Remove `.timeline-item__project-origin` from `apps/desktop/src/styles/scheduled-tasks.css` and its use in `timeline-item.tsx`. A message with a header never reaches the bubble branch any more.

In `TimelineItem`'s user branch (`timeline-item.tsx`): when `parseThreadMessage(item.text)` is not null and `scheduledOrigin` is undefined, return `<ThreadMessageRow .../>` before the bubble code. Messages without a header and scheduled messages keep the bubble.

### D5. Expand state and thread opening through the virtualized timeline

Expand state lives in `ConversationTimeline` (`conversation-timeline.tsx`), like `expandedToolCallIds`, so a row that scrolls out and back keeps its state while the thread is shown:

- `const [expandedThreadMessageIds, setExpandedThreadMessageIds] = useState<Set<string>>(() => new Set())` and a `toggleThreadMessage(id)` `useCallback` that flips one id.
- Pass both through `MeasuredTimelineItem` to `TimelineItem` as `expandedThreadMessageIds` and `onToggleThreadMessage`. `ThreadMessageRow` gets `expanded={expandedThreadMessageIds.has(item.id)}`.
- Add both props to `areMeasuredTimelineItemPropsEqual`.
- No pruning effect is needed. `ConversationTimeline` is keyed by `selectedSessionKey` in `App.tsx`, so the set resets when the thread changes, and that is the only time it is reset.

Thread opening:

- `ConversationTimeline` gets two new optional props: `openableThreadIds?: ReadonlySet<string>` and `onOpenThread?: (threadId: string) => void`. Pass them through `MeasuredTimelineItem` and `TimelineItem`, and add both to `areMeasuredTimelineItemPropsEqual`. `ThreadMessageRow` gets `canOpenThread={openableThreadIds?.has(message.threadId) ?? false}`.
- In `App.tsx`, before any early return, compute a key string of every non-archived session as `${workspace.id}:${session.id}`, sorted and joined with `"\n"` (empty when there is no snapshot). Build `openableThreadIds` with `useMemo` on that string, so its identity changes only when a thread is added, archived or restored.
- In `App.tsx`, `onOpenThread` is a `useCallback` with no dependencies. It reads the latest snapshot through a ref (set on each render, as `selectThreadRef` is), finds the non-archived session whose `${workspace.id}:${session.id}` equals the id, and calls `selectThreadRef.current({ workspaceId, sessionId })`. It does nothing when none is found.

### D6. Row height estimate

In `estimateRowHeight` (`timeline-layout.ts`), case `"message"`: when `item.role === "user"` and `parseThreadMessage(item.text)` is not null, return `36`. The collapsed row is one line, so a long worker report no longer reserves a tall row that then shrinks.

### D7. Queued list

In `queued-composer-messages.tsx`:

- `queuedPreview(text)`: for a parsed header, return `${summary.sender} · ${summary.preview}` from `summarizeThreadMessage`.
- Add the class `queued-composer-message--thread` to the row element when `parseThreadMessage(message.text)` is not null. Style it in `apps/desktop/src/styles/main.css`, next to `.queued-composer-message__text`: muted text colour, one line with ellipsis.
- The Edit button stays hidden for such rows, as today. Steer and Delete stay.

## Test details

All new core tests go in `apps/desktop/tests/core/same-project-thread-messages.spec.ts`, except the notice test. Use the file's `setup()`, `threadsInWorktrees()`, `tool()` and `idOf()`. Before each click in the transcript, call `waitForTimelineLayout(s.window)` from `tests/helpers/electron-app.ts`, as `tests/AGENTS.md` asks. Multi-line messages use `"\n\n"` between paragraphs.

- **"a parent and its child message each other with the origin header"**: `parent = await s.thread(s.worktreeA.id, "Parent 3P")`. Call `tool(s.harness, parent, "create_child_thread", { prompt: "Child brief 2C" })` with a `toolCallId`, as `createChild` in `child-completion-notice.spec.ts` does. Find the child in `list_threads` from the parent (relationship `child`) and send it "Child task 4D". Wait until `receivedByModel(s.server, "Child task 4D")` is defined and compare it exactly. Parse that message with `parseThreadMessage` to get the reply id. Read the child's session title from `getDesktopState` right before the child sends. Call `tool(s.harness, childRef, "send_message_to_thread", { thread_id: <parsed threadId>, message: "Child report 5E" })`, where `childRef` comes from `orchestrationChildren[0]`. Compare the parent's received message exactly. Wait with `expect.poll` for each received message. The child's own run also causes a "Worker run ended" notice in the parent. The test ignores it.
- **"a message from another thread is a collapsed row, not a user bubble"**, **"clicking the row shows the full message as markdown"**, **"the sender in the expanded card opens the sending thread while it exists"**: the caller in worktree A sends the receiver in worktree B with `tool(...)`, then `s.select(RECEIVER_TITLE)` and wait for the assistant reply "Noted." in the transcript. For the open test, check `(await getDesktopState(s.window)).selectedSessionId === caller.sessionId` with `expect.poll`. Archive the sender with `s.archive(SENDER_TITLE)`, then `s.select(RECEIVER_TITLE)` and expand the row again.
- **"a queued message from another thread shows one muted line"**: same steps as the existing "a queued message from a sibling worktree shows the sending thread", with the two-paragraph message.
- **"the notice starts with the worker's origin header"** goes in `apps/desktop/tests/core/child-completion-notice.spec.ts`. Copy the start of "an idle parent is told when its worker finishes without reporting", with the reply "Header reply 6H". Build the expected header with `formatThreadMessage({ project, threadId: "<child workspaceId>:<child sessionId>", title: child.title }, "")` and check that the parent's last user message starts with that string followed by `[Worker run ended]`. Take `project` from the app state: the name of the workspace whose id is the child workspace's `rootWorkspaceId`, or the child workspace itself when it has none.
- **"the row summary names the sender and the first line"** goes in `apps/desktop/tests/unit/thread-message.spec.ts`. Build the notice body with `buildChildCompletionNotice({ title: "Worker 2", childThreadId: "c-1", status: "failed", finalReply: "Done.\nStatus: completed" })`.

Existing tests that change:

- `same-project-thread-messages.spec.ts`: delete "a message within the caller's own worktree is unchanged". Its requirement is removed.
- `cross-project-thread-messages.spec.ts`, step "a same-project send arrives unlabelled, exactly as written": rename it "a same-project send names the sending thread". Expect `message-project-origin` to read `From thread Sender thread`, and the received message to equal `formatThreadMessage({ project: basename(alpha), threadId: <sender key>, title: "Sender thread" }, SAME_PROJECT_MESSAGE)`.
- `child-completion-notice.spec.ts`: `notices()` matches `parseThreadMessage(item.text)?.body.startsWith(NOTICE)` instead of `item.text.startsWith(NOTICE)`. In "the notice leaves the parent's draft alone", wait for a `thread-message-preview` whose text starts with `Run ended:` instead of `toContainText(NOTICE)`. In "a busy parent gets the notice after its current turn", the order check still uses `parentText`, which holds the full text.
- `thread-message.spec.ts`: use the new names.
- Core tests whose scripted model compares a message sent with `send_message_to_thread` to the exact text must compare the body instead (for example `parseThreadMessage(text)?.body ?? text`). Run each of these files and fix what fails: `archived-schedules-removed`, `child-parent-flag`, `composer-shell-commands`, `orchestration-runtime-tools`, `quiet-notifications`, `stop-child-thread`, `thread-archive-stops-work`, `thread-message-delivery`. Change only matchers. Do not change what a test proves.

## Risks / Trade-offs

- [Side effect of custom messages: extension `input` hook] -> pi does not run an extension's `input` hook for a custom message, so extensions no longer see thread messages there. They still see the turn start (`agent_start`). `child-parent-flag.spec.ts` now waits for `agent_start` instead of `input`. No product feature uses the `input` hook for thread messages.
- [Side effect of custom messages: missing credentials] -> A receiver that cannot start its turn may report "Unknown provider" in the `send_message_to_thread` error. pi's `prompt()` checks the API key before it starts a run, but `sendCustomMessage` does not, so the failure comes from pi's model runtime. The tool still returns an error and does not report the message as sent. `thread-message-delivery.spec.ts` also accepts "Unknown provider", so the scenario "Recipient without provider credentials" is reworded to name it (MODIFIED in the thread-messages delta).

- [The sender's title is the title at send time] -> A thread renamed later still shows its old title on old messages. The id in the header stays right, so the open button still works.
- [Collapsed text is not found by thread search] -> Accepted, as for collapsed tool calls (spike 6).
- [A brand new thread whose first message comes from another thread] -> Its auto title is made from a text that starts with the header, as already happens today for messages from other worktrees. Not changed here.
- [Messages within one worktree to a running receiver still go through the composer path] -> Unchanged behaviour. The header does not change how they are queued.

## Review fix round 1

The review of PR #86 at `01d00ca6` found that a person who types or pastes the origin header gets their own message drawn as another thread's row (finding 2). The user asked for plumbing that makes this impossible. A message one thread sends another is no longer a user message with a text header. It is a pi custom message whose sender is recorded in structured `details`. The timeline and the queued list decide "row or bubble" from the message kind and its recorded sender, never from text.

Where this section differs from D1 to D7 above, this section wins. D2's choice of two delivery paths, D4's early return in the user branch, D6's estimate for user messages and D7's text test are replaced as described below.

### Spikes (round 1)

The spike is `/tmp/spike-thread-custom/spike.test.mts`. It uses the worktree's built driver (`packages/pi-sdk-driver/dist`) and the installed pi (`@earendil-works/pi-coding-agent` 1.8.0) with a stream function that records each model request. The command is `env -u PI_GUI_PROCESS_ROLE W=<worktree> node --experimental-strip-types --test spike.test.mts`, and both tests pass. (`PI_GUI_PROCESS_ROLE` is set in pi-gui's own agent threads, and the catalog refuses writes with it set. CI and normal shells do not set it.)

1. **An idle thread starts a turn. Passed.** `session.sendCustomMessage({ customType: "pi-gui.thread-message", content, display: true, details }, { triggerTurn: true })` started a run. The model request's last message had role `user` and exactly the content text. The driver emitted `transcriptItemAppended` with a `custom` item and then `runCompleted`.
2. **A running thread takes steer and follow-up. Passed.** While a run was held, `sendCustomMessage(..., { deliverAs: "followUp" })` and then `{ deliverAs: "steer" }` were sent. The model saw `user first`, `ANSWER`, the steer, `ANSWER`, the follow-up, all in one run. pi emitted `message_start` for each with its `details` (ids in order `s1`, `f1`). `session.clearQueue()` dropped a queued custom follow-up: the model never saw it. Two facts matter for the driver:
   - Queued custom messages are not in `session.getSteeringMessages()`, `getFollowUpMessages()` or `pendingMessageCount`. pi's agent queues are private. So the driver cannot count them the way it counts user messages. It marks one as delivered when pi emits `message_start` for it, by the id in `details`.
   - When pi is not streaming, `sendCustomMessage` without `triggerTurn` appends the message with no turn (`agent-session.js`, `sendCustomMessage`). So the driver hands a queued thread message to pi only while `session.isStreaming`. Otherwise it stays in the driver's queue, and `startQueuedMessageWhenIdle` starts it.
3. **It survives a restart. Passed.** The session file holds `{"type":"custom_message","customType":"pi-gui.thread-message","content":...,"display":true,"details":{...}}`. After `closeSession` and `openSession` in a new driver, pi's reloaded message had the same `details`. Queued steer and follow-up messages were saved the same way. The driver's transcript item (live and reloaded) had `customType` and `text` but no details. See point 5.
4. **The app's queue. Answered by reading the code.** No queued type can carry a sender today, and every layer copies a queued message field by field: `SessionQueuedMessage` (`packages/session-driver/src/types.ts`), `cloneQueuedMessage` and `queuedMessageFromInput` (driver), `QueuedComposerMessage` (`apps/desktop/contracts/desktop-state.ts`), `toSessionQueuedMessages` and `mergeQueuedComposerMessages` (`app-store-utils.ts`), and `buildQueuedComposerMessage` (`app-store-composer.ts`). Each gets one optional `threadMessage` field (F2, F4). Arguments cross the runtime process as JSON (`SESSION_METHODS` in `process/protocol.ts`), so the field needs no protocol change. The app adds a user row when it gets `queuedMessageStarted` (`app-store-timeline.ts`), so it must skip that for a thread message. The driver's custom item arrives on its own through `transcriptItemAppended`.
5. **Readers of custom messages. Answered by reading the code.** `SessionTranscriptCustomMessage` needs a typed field. `customMessageTranscriptItem` (`session-supervisor-utils.ts`) builds every custom item: live on `message_end`, from an appended `custom_message` entry, and on reload. It gets the whole pi message with `details`, so one change covers all three. Other readers:
   - `transcriptText` in `app-store-orchestration.ts` (read_thread) prints `[pi-gui.thread-message] <content>`. The content starts with the origin header, so read_thread still tells its source. `transcriptRole` reads it as `system` where an in-worktree message used to read as `parent`. This is accepted and not changed.
   - `timeline-turns.ts` starts a turn only at a user message. Unchanged, every run a worker starts in a lead would merge into the previous turn's "Worked for" marker. F6 counts a thread message as a turn start.
   - `lastRunOutcome` (`session-supervisor-utils.ts`) counts only `role: "user"` as unanswered input, and the notice status uses it. F3 counts a thread message too.
   - `turn-capture.ts` `userEntryIds` and the turn-change cards anchor on `message` items only. They need no change.
   - `initialPromptDeliveryStatus` (`app-store-orchestration.ts`) finds the prompt as a user message with the same text. F5 lets it match the thread message by its id.
   - Auto titles are asked for by the app itself, not taken from transcript user messages. They need no change.

### F1. The shared type

New file `packages/session-driver/src/thread-message.ts`, exported from `packages/session-driver/src/index.ts`:

```ts
export const THREAD_MESSAGE_CUSTOM_TYPE = "pi-gui.thread-message";

export interface ThreadMessageDetails {
  /** Unique per message; the driver matches pi's delivery events with it. */
  readonly id: string;
  readonly kind: "message" | "run-ended";
  readonly senderWorkspaceId: string;
  readonly senderSessionId: string;
  readonly project: string;
  /** Absent for a message from another project. */
  readonly title?: string;
  /** The run status; only for kind "run-ended". */
  readonly status?: string;
}

/** The details of a thread message, or undefined when they do not have this shape. */
export function readThreadMessageDetails(details: unknown): ThreadMessageDetails | undefined;
```

`readThreadMessageDetails` returns a new object with only these fields. It requires `id`, `senderWorkspaceId`, `senderSessionId` and `project` to be non-empty strings and `kind` to be one of the two values. It keeps `title` and `status` only when they are strings. Otherwise it returns undefined.

### F2. Driver types

In `packages/session-driver/src/types.ts` add `readonly threadMessage?: ThreadMessageDetails` to `SessionMessageInput` and `SessionQueuedMessage`. In `packages/session-driver/src/transcript.ts` add the same field to `SessionTranscriptCustomMessage`.

### F3. Driver delivery (`packages/pi-sdk-driver/src/`)

- `customMessageTranscriptItem` (`session-supervisor-utils.ts`): when `message.customType === THREAD_MESSAGE_CUSTOM_TYPE` and `readThreadMessageDetails(message.details)` is defined, add it as `threadMessage`.
- `lastRunOutcome`: treat a message with `role === "custom"` and `customType === THREAD_MESSAGE_CUSTOM_TYPE` like a user message (it sets `unansweredUserMessage`).
- `session-supervisor.ts`, a module helper:
  ```ts
  function threadCustomMessage(text: string, details: ThreadMessageDetails) {
    return { customType: THREAD_MESSAGE_CUSTOM_TYPE, content: text, display: true, details };
  }
  ```
- `sendReadyMessage`: when `input.threadMessage` is set, `isExtensionCommand` is false and `shell` is undefined, without calling `isExtensionCommand` or `parseShellCommand`.
- `sendCheckedMessage`, the branch that calls `session.prompt` for a normal send (not the extension-command branch): when `input.threadMessage` is set, call `await session.sendCustomMessage(threadCustomMessage(input.text, input.threadMessage), { triggerTurn: true })` instead of `session.prompt`. Keep the `try`/`finally` around it unchanged.
- `queuedMessageFromInput`: copy `input.threadMessage` when set.
- Replace `queuePrompt(session, text, mode, images)` with `queueMessageWithPi(session, message: SessionQueuedMessage)`. For a thread message, it calls `session.sendCustomMessage(threadCustomMessage(message.text, message.threadMessage), { deliverAs: message.mode })`, but only when `session.isStreaming`. When pi is not streaming it does nothing. For any other message, it builds the images and `injectFileAttachmentPreamble` text and calls `session.steer` or `session.followUp`, as `queueWithPi` and the queued branch of `sendCheckedMessage` do today. Both callers use it.
- `forgetDeliveredQueuedMessages`: split `inPi` into thread messages and the rest. Count the rest against `getSteeringMessages()` and `getFollowUpMessages()` as today. A thread message is held while its id is not in `record.startedQueuedMessageIds`.
- `mapAgentEvent`, case `message_start`: when the message has `role === "custom"`, `customType === THREAD_MESSAGE_CUSTOM_TYPE` and readable details with id `id`, find the queued message. Take `record.startingQueuedMessage` when its `threadMessage?.id === id` (clear it and set `record.updatedAt`, as `takeStartingQueuedMessage` does). Otherwise, remove the entry with `threadMessage?.id === id` from `record.queuedMessages`. When one is found, add its id to `record.startedQueuedMessageIds` and return `queuedMessageStarted` and `sessionUpdatedEvent`, as the user branch does. In the user branch, `takeStartingQueuedMessage` must not take a starting message that has `threadMessage`.
- `startQueuedMessageWhenIdle`: pass `threadMessage: starting.threadMessage` to `sendReadyMessage` when it is set.

pi delivers a queued message between draining its agent queue and emitting `message_start`. A queue rebuild in that short window could hand the message to pi again. User messages have the same window today, because pi removes their text from its list only at `message_start`. This change keeps that parity and does not close the window.

### F4. App delivery (`apps/desktop/`)

- `contracts/desktop-state.ts`: add `readonly threadMessage?: ThreadMessageDetails` to `QueuedComposerMessage`.
- `electron/application/app-store-utils.ts`: `toSessionQueuedMessages` and `mergeQueuedComposerMessages` copy `threadMessage` when set.
- `electron/conversation/app-store-composer.ts`:
  - `buildQueuedComposerMessage` takes an optional `threadMessage` and copies it.
  - `deliverBackgroundInstruction` takes a new option, `threadMessage?: ThreadMessageDetails`. When it is set, the queued branch passes it to `buildQueuedComposerMessage`. The idle branch does not append the optimistic user message and does not publish the transcript. It calls `store.driver.sendUserMessage(sessionRef, { text: instruction, attachments: [], threadMessage })`. `rollbackOnError` has nothing to roll back then. Add the option to `ConversationOwner` and to `OrchestrationOwnerHost.deliverBackgroundInstruction`.
- `electron/conversation/app-store-timeline.ts`, case `queuedMessageStarted`: call `appendQueuedUserMessage` only when `event.message.threadMessage` is undefined.

### F5. Orchestration (`electron/orchestration/app-store-orchestration.ts`)

- `sendMessageToThreadToolResult` keeps the forged-header check, the shell check on the body, and `delivered = formatThreadMessage(...)` as they are. It builds the details:
  ```ts
  const threadMessage: ThreadMessageDetails = {
    id: randomUUID(),
    kind: "message",
    senderWorkspaceId: parentRef.workspaceId,
    senderSessionId: parentRef.sessionId,
    project: senderProject?.name ?? parentRef.workspaceId,
    ...(crossProject ? {} : { title: store.sessionFromState(parentRef)?.title ?? "" }),
  };
  ```
  Every target goes through `store.deliverBackgroundInstruction(target.sessionRef, delivered, { rollbackOnError: true, deliverAs, threadMessage })`. Remove the `submitComposerToSession` call there. If `submitComposerToSession` is then unused in `OrchestrationOwnerHost`, keep it, because `create_child_thread` and `sendChildThreadFollowUp` still use it. Remove `outsideListing` from this function where it is no longer read.
- `launchPromptDelivery`, `initialPromptDeliveryStatus` and `requireInitialPromptRun` take `isPrompt: (item: TranscriptMessage) => boolean` instead of `prompt: string`. The `create_child_thread` callers pass `(item) => item.kind === "message" && item.role === "user" && item.text === prompt`. `sendMessageToThreadToolResult` passes `(item) => item.kind === "custom" && item.threadMessage?.id === threadMessage.id`.
- `sendChildNotice` passes `threadMessage: { id: randomUUID(), kind: "run-ended", status, senderWorkspaceId: childRef.workspaceId, senderSessionId: childRef.sessionId, project: project?.name ?? childRef.workspaceId, title: child.title }` to `deliverBackgroundInstruction`. The text stays `formatThreadMessage(..., buildChildCompletionNotice(...))`.

### F6. Renderer (`apps/desktop/src/features/conversation/` and `contracts/thread-message.ts`)

- `contracts/thread-message.ts`: keep `formatThreadMessage` and `parseThreadMessage`; the forged-header check and tests use them. Replace `summarizeThreadMessage(message: ThreadMessage)` with:
  ```ts
  /** The message text after its origin header. */
  export function threadMessageBody(details: ThreadMessageDetails, text: string): string;
  export function summarizeThreadMessage(
    details: ThreadMessageDetails,
    text: string,
  ): ThreadMessageSummary;
  ```
  `threadMessageBody` builds `formatThreadMessage({ project, threadId: \`${senderWorkspaceId}:${senderSessionId}\`, title }, "")`from the details. It returns the rest of`text`when`text`starts with that prefix, and`text`otherwise. In`summarizeThreadMessage`:
  - `sender` is `From thread ${title}` when `title !== undefined`, else `From project ${project}`.
  - For `kind === "run-ended"`, `preview` is `Run ended: ${status}`, or `Run ended` when there is no status.
  - Otherwise, `preview` is the first non-blank line of `threadMessageBody(details, text)`, trimmed.
- `thread-message-row.tsx`: the props become `details: ThreadMessageDetails`, `text: string`, `expanded`, `onToggle`, `canOpenThread`, `onOpenThread`. The thread id is `${details.senderWorkspaceId}:${details.senderSessionId}`. The card renders `threadMessageBody(details, text)`.
- `timeline-item.tsx`:
  - In `TimelineMessage`, remove `parseThreadMessage` and the `ThreadMessageRow` return. The bubble body is `annotated ? annotated.body : item.text`.
  - In `TimelineItem`, case `"custom"`: when `item.threadMessage` is set, return `ThreadMessageRow` with `expanded={expandedThreadMessageIds?.has(item.id) ?? false}`, `onToggle={() => onToggleThreadMessage?.(item.id)}`, `canOpenThread={openableThreadIds?.has(<thread id>) ?? false}` and `onOpenThread`. Otherwise return `TimelineCustomMessage` as today.
- `timeline-layout.ts`, `estimateRowHeight`: remove the check in case `"message"`. In case `"custom"`, return `36` when `item.threadMessage` is set.
- `timeline-turns.ts`: replace `isUserMessage` with `startsTurn(item)`, which is true for a user message and for a `custom` item with `threadMessage`. Use it everywhere `isUserMessage` is used.
- `queued-composer-messages.tsx`: read `message.threadMessage` instead of parsing text, for the preview (`${sender} · ${preview}` from `summarizeThreadMessage(message.threadMessage, message.text)`), for the `queued-composer-message--thread` class, and for hiding Edit.
- No code reads a text header to decide how to draw a message. Old transcripts are not migrated. A user message saved before this change whose text starts with the header shows as a normal bubble with its full text.

### F7. Trust

Only the app writes `pi-gui.thread-message` messages. A model can write text but not a custom message, so neither a model nor a person typing in the composer can make a row. An installed extension can call `pi.sendMessage` with any `customType`, as it can for `pi-gui.card`. Extensions are code the user chose to run, so this change does not guard against them.

### Test details (round 1)

- **Driver tests**: new file `packages/pi-sdk-driver/test/thread-messages.test.mts`. Build it on `test/queue-after-settle.test.mts`: the same `setUp` with `PiSdkDriver`, `createAgentSessionRuntimeWithNpmFallback`, a `streamFunction` held by `modelGate`, and the `holdCompletion` / `releaseCompletion` subscription. The stream function also records each request's messages, flattened to `{ role, text }`. Each test builds its details with `{ id, kind: "message", senderWorkspaceId: "w-1", senderSessionId: "s-1", project: "proj", title: "Sender" }` and a text from `formatThreadMessage`. Because the driver package cannot import from the desktop app, it writes the text as a literal, for example `'[Message from project "proj" in thread "w-1:s-1" titled "Sender"]\n\nBody 1A'`.
  - "a thread message to an idle thread starts a turn and keeps its sender after reopening":
    1. `driver.sendUserMessage(ref, { text: T1, threadMessage: D1 })`, then wait for `runCompleted`. The last request's last message is `{ role: "user", text: T1 }`. `getTranscript` holds exactly one `custom` item, with `customType: "pi-gui.thread-message"`, `text: T1` and `threadMessage` deep-equal to `D1`. It holds no user `message` item.
    2. Call `holdCompletion()`, send a plain user message "first", and wait until pi is not streaming. Then `replaceQueuedMessages(ref, [{ id: "q2", mode: "followUp", text: T2, threadMessage: { ...D1, id: "q2" }, createdAt, updatedAt }])`, call `releaseCompletion()`, and wait for the next `runCompleted`. One `queuedMessageStarted` event has message id `q2`. The last request ends with `T2` as role `user`. The transcript has a second custom item with `threadMessage.id === "q2"`, and no user item with text `T2`.
    3. Close the session, open it in a new `PiSdkDriver` on the same agent dir and catalog, and call `getTranscript`. Both custom items still have their `threadMessage`.
  - "a running thread takes thread messages as steer and follow-up, each once":
    1. Hold `modelGate` and send the user message "first".
    2. While it streams, `replaceQueuedMessages` with `[F (followUp thread message, id "f"), S (steer thread message, id "s")]`. Then call `replaceQueuedMessages` again with `[F, S, U]`, where `U` is a plain user follow-up "after". This second call is a rebuild while they wait.
    3. Release the gate and wait for the run to end.
    4. Expect exactly one `runCompleted`. The last request's messages after the system message are `first`, `ANSWER`, `S`, `ANSWER`, `F`, `ANSWER`, `after`, in order, and `S` and `F` each appear exactly once across that list. `queuedMessageStarted` was emitted once each for `s`, `f` and `U`'s id. The final snapshot's queue is empty.
- **"a person's own message that starts with the origin line stays a bubble"** goes in `apps/desktop/tests/core/same-project-thread-messages.spec.ts`:
  1. `setup()`, `threadsInWorktrees()`, `s.select(RECEIVER_TITLE)`.
  2. Fill the composer with `FORGED = '[Message from project "x" in thread "a:b" titled "Fake"]\n\nTyped note 5P'` and press Enter. Wait for "Noted." and call `waitForTimelineLayout`.
  3. Expect 0 `thread-message-row` in the transcript, and one `.timeline-item__bubble` that contains `[Message from project "x" in thread "a:b" titled "Fake"]` and "Typed note 5P".
  4. Fill and send "HANG", and wait until the receiver's status is `running`, as "a queued message from a sibling worktree shows the sending thread" does.
  5. Fill the composer with `FORGED` again, with "Queued note 5Q" in place of "Typed note 5P", and press Enter.
  6. Expect one `queued-composer-message` row. It must not have the class `queued-composer-message--thread`, and it must have an `Edit` button.
     On the code at `01d00ca6`, step 3 fails: the message is drawn as a row.
- **"the notice starts with the worker's origin header"**: as R7 in `tasks.md`, plus this check after the request check: `await select(rig, rig.parent)`, then `waitForTimelineLayout`, then expect a `thread-message-preview` in the transcript with the text `Run ended: completed`.
- **"the row summary names the sender and the first line"** in `apps/desktop/tests/unit/thread-message.spec.ts` uses the new signature. Case 1 has details with title "T" and the text `formatThreadMessage(origin, "\n  First line  \nSecond line")`. Case 2 has details with project "beta" and no title. Case 3 has details `{ kind: "run-ended", status: "failed", title: "Worker 2", ... }` with a notice text whose final reply holds the line `Status: completed`. Expected: sender "From thread T" and preview "First line"; sender "From project beta"; sender "From thread Worker 2" and preview "Run ended: failed".
- Existing tests to change in round 1:
  - `child-completion-notice.spec.ts`: `notices()` returns the `text` of transcript items with `kind === "custom"` and `threadMessage?.kind === "run-ended"`. `parentText()` also joins the `text` of `custom` items.
  - `lastRunOutcome`: add a case to the existing `lastRunOutcome` tests in `packages/pi-sdk-driver/test/session-supervisor-utils.test.mts`. A completed assistant reply followed by a custom message with `customType: "pi-gui.thread-message"` gives `"incomplete"`.
  - Then run the files listed in task 5.1 and R8 again, and fix only matchers.
