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

- [The sender's title is the title at send time] -> A thread renamed later still shows its old title on old messages. The id in the header stays right, so the open button still works.
- [Collapsed text is not found by thread search] -> Accepted, as for collapsed tool calls (spike 6).
- [A brand new thread whose first message comes from another thread] -> Its auto title is made from a text that starts with the header, as already happens today for messages from other worktrees. Not changed here.
- [Messages within one worktree to a running receiver still go through the composer path] -> Unchanged behaviour. The header does not change how they are queued.
