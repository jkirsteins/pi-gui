## Context

See `proposal.md` for why. The epic's decisions in `docs/remote-architecture.md` are binding. Decided for this change by the user and the lead:

- The phone is one more view of main's state, like a window: numbered pushes, a full push after a gap or a new subscribe, its own open thread. It reuses the window push machinery where it fits, with a projection step to the protocol's types.
- Every `subscribe` gets a full snapshot.
- Needs-you means the same as the sidebar's waiting dot. Reuse that rule.
- Opening a thread or paging on the phone never changes a window's selection or view.
- Leave out what the MVP does not show (epic "Out of scope"): diffs, terminal, settings, model and thinking pickers, attachments, extension views, the backlog viewer. Leave out archived threads, thinking blocks and images.
- The desktop picks the page size and trims every message to the 65519-byte plaintext limit.
- Commands use the same validation as the matching window request. An invalid command, or one for an unknown or archived thread, gets `ok: false` and a short error and changes nothing.
- The "sent from phone" mark survives a restart and lives in pi-gui's own data, without forking pi.
- One phone at a time (user, 2026-12-14).
- Wire types come from `crates/pi-remote-protocol`. Optional field additions are allowed, but this design needs none.

## Goals / Non-Goals

Goals: the scenarios in `specs/desktop-remote-api/spec.md` and the changed scenario in `specs/desktop-remote-bridge/spec.md`.

Non-goals:

- Answering cards (TASK-360.9), starting threads (TASK-360.11), pairing, confirm and revoke UI (TASK-360.6), push registration (TASK-360.12), size hardening beyond the plaintext limit (TASK-360.13), CI, non-macOS.
- No change to `crates/pi-remote-protocol`, `crates/pi-remote-core`, the relay, or the bridge's Rust state machine (`crates/pi-remote-node/src/`). Only the test phone example in `crates/pi-remote-node/examples/` changes.
- No phone-side mark. The protocol's `TranscriptEntry` stays as it is; acceptance criterion 6 asks for the mark in the desktop transcript only.

## Pre-design spikes and checks

Run on 2026-12-15 on macOS 27, Apple silicon, Node 26.4.0, `@earendil-works/pi-coding-agent` 1.8.0 (the version in this worktree's lock file), in `/tmp/spike-360-5`, outside the worktree. Code checks were done by reading this worktree at `87a4013d`.

| #   | What was tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A marker entry written in pi's user `message_end` listener ends up as the user message's parent. Script `/tmp/spike-360-5/mark.mjs`: a real `AgentSession` with `SessionManager.create`, a scripted `streamFunction`, a `session.subscribe` listener that calls `sessionManager.appendCustomEntry("pi-gui.sent-from", { device: "phone" })` on `message_end` of chosen user messages. Cases: an idle `prompt`, a second idle prompt, then while the reply is held a `steer` and a `followUp`. Then `SessionManager.open(file)` and each user entry's parent was read. | Holds. Output: `"phone idle" marked: true`, `"desk idle" marked: false`, `"phone steer" marked: true`, `"desk follow" marked: false`. Reason, from `agent-session.js` lines 827 to 843: pi awaits extension handlers, then calls listeners synchronously (`_emit` is a plain loop), then `appendMessage`, with no await in between. So a synchronous append in the listener is always the entry right before the user message.                                                                                                                                            |
| 2   | The marker does not reach the model. Same script, logging the roles of `context.messages` in each model call.                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Holds. The calls saw `system,user`, then `...,assistant,user` and so on, with no extra message. A `custom` entry (as opposed to a custom message) is not sent to the model.                                                                                                                                                                                                                                                                                                                                                                                               |
| 3   | Sizes. Script `/tmp/spike-360-5/size.mjs` with UUID ids.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | One typical `ThreadSummary` is 285 bytes. 100 typical threads plus 10 projects are 30386 bytes. 100 threads with 120-emoji titles plus 100 projects are 88426 bytes, so a count limit alone does not keep a snapshot under 65519 bytes and a byte budget is needed (Decision 5). `thread_order` plus `removed_threads` of 100 ids are 15238 bytes. An entry of 8192 ASCII bytes is 8254 bytes of JSON, of 8192 quote characters 16446, of 8192 control characters 49214.                                                                                                  |
| 4   | What the bridge does with main's message (`crates/pi-remote-node/src/bridge.rs` 171 to 181, `pi-remote-protocol/src/session.rs` 41 to 48).                                                                                                                                                                                                                                                                                                                                                                                                                            | The bridge parses main's JSON as `Message`, re-serializes it with serde and drops it without a word when it does not parse or is over 65519 bytes. So main must measure before it sends. serde's output is never longer than `JSON.stringify` for the same valid message (same escapes; serde also skips empty optional fields).                                                                                                                                                                                                                                          |
| 5   | When the bridge reports the phone (`bridge.rs` 272 to 276 and 337 to 341).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Every dropped session reports `phone { connected: false }`. Every new session reports `connected: true` before it hands over its first message. So a phone view can live exactly as long as one connection.                                                                                                                                                                                                                                                                                                                                                               |
| 6   | Streaming reaches main's state listeners for any thread (`app-store.ts` 334 to 344, `streaming-ui-publisher.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Holds. Deltas of every session are flushed every 50 ms with `this.emit()`, and the window owner already re-reads a window's transcript on each emit by array identity. The phone view can do the same.                                                                                                                                                                                                                                                                                                                                                                    |
| 7   | The sidebar's rules can run in main.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `buildThreadSidebarModel` and `threadIndicator` in `src/features/threads/thread-groups.ts` import from `apps/desktop/contracts/`, `./stage-title` and `../workflows/workflow-progress`. All three files are plain TypeScript. Moving them to `contracts/` lets main use the exact same rule (Decision 3). `threadCards` reads `workflows` and `sessionExtensionUiBySession`, both in main's state. Status, widget and title UI updates change that state through extension UI listeners without an emit (`app-store.ts` 5149 to 5163), so the view also listens to those. |
| 8   | Loading a transcript for the phone has no side effects (`ensureTranscriptLoaded`, `app-store.ts` 3956).                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Holds. It reads the driver's transcript into the cache and records the file stat for that session only. It does not select, mark viewed or start a run.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 9   | The composer submit touches the composer (`app-store-composer.ts` 534 to 860).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `submitComposer` reads the thread's composer attachments and writes the text back to the composer draft on failure. `submitComposerToSession` clears the draft, attachments and queued edit when queueing, unless `cardText` is set. So the phone needs its own path that keeps the composer like card text does (Decision 7).                                                                                                                                                                                                                                            |
| 10  | The existing bridge scenario still holds.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | "a Rust test phone pairs and gets an encrypted answer" starts with no workspace. With the real projection the first snapshot is still `{"seq":1,"projects":[],"threads":[]}`. Only the requirement text changes.                                                                                                                                                                                                                                                                                                                                                          |
| 11  | The runtime process protocol passes message objects through (`packages/pi-sdk-driver/src/process`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Holds. No field whitelist; `literal` crosses today. A new optional `sentFrom` field crosses the same way. The driver copies `literal` by hand in a few places (`session-supervisor.ts` 1903 and 4588); `sentFrom` must be copied next to it.                                                                                                                                                                                                                                                                                                                              |

## Decisions

### 1. Files

New:

- `apps/desktop/electron/windows/push-scheduler.ts`: the generic push scheduler (Decision 2).
- `apps/desktop/electron/remote/phone-projection.ts`: pure functions from main's state to protocol messages (Decisions 3 to 5).
- `apps/desktop/electron/remote/phone-view.ts`: the `PhoneView` class (Decision 6).
- `apps/desktop/electron/remote/phone-commands.ts`: `handlePhoneCommand` (Decision 7).
- `apps/desktop/contracts/stage-title.ts` and `apps/desktop/contracts/thread-groups.ts`, moved from `apps/desktop/src/features/threads/`, and `apps/desktop/contracts/workflow-progress.ts`, moved from `apps/desktop/src/features/workflows/` because `thread-groups.ts` imports it and `contracts/` must not import renderer code. Only their import paths change. Update every import, including the unit tests `stage-title.spec.ts`, `thread-groups.spec.ts` and `workflow-progress.spec.ts`. Delete the old files.
- Tests: `apps/desktop/tests/unit/phone-view.spec.ts`, `phone-projection.spec.ts`, `phone-commands.spec.ts`, `apps/desktop/tests/core/remote-api.spec.ts`, `packages/pi-sdk-driver/test/sent-from-phone.test.mts`, `scripts/remote-protocol-types.test.mjs` (added to the root `test:guards` list).

All protocol types (`Message`, `StateSnapshot`, `StateChange`, `ThreadSummary`, `Project`, `TranscriptEntry`, `TranscriptPage`, `ThreadAction`, `ThreadStatus`, `EntryKind`) are imported from `crates/pi-remote-protocol/generated/pi-remote-protocol.ts` with a relative path, as `remote-bridge-owner.ts` imports the bridge types. Derived types such as `Omit<StateChange, "seq" | "base">` are fine; a new declaration with a generated name is not.

### 2. The generic push scheduler

`push-scheduler.ts`:

```ts
export type Push<S, C> =
  | { readonly kind: "full"; readonly seq: number; readonly state: S }
  | {
      readonly kind: "delta";
      readonly seq: number;
      readonly baseSeq: number;
      readonly delta: C;
      readonly state: S;
    };

export interface PushSchedulerOptions<S, C> {
  readonly send: (push: Push<S, C>) => void;
  readonly diff: (previous: S, next: S) => C | undefined;
  readonly intervalMs?: number; // default STATE_PUSH_INTERVAL_MS (50)
  readonly now?: () => number; // default performance.now()
  readonly setTimer?: (callback: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}

export class PushScheduler<S, C> {
  protected pending: S | undefined;
  protected lastSent: S | undefined;
  protected lastFullSeq: number;
  update(state: S): void; // sets pending, schedules
  requestFull(): void; // the next flush is a full push
  reset(): void;
  dispose(): void;
}
```

Move the timing, `seq`, `needsFull` and flush logic out of `StatePushScheduler` into it unchanged. A flush whose `diff` returns `undefined` sends nothing and still records the state as sent, as today. `StatePushScheduler` extends `PushScheduler<DesktopAppState, DesktopStateDelta>` with `diff: diffDesktopState`. It keeps its revision guard and draft-source rule in `update` (then calls `super.update`), `foldExtensionUi`, and `requestFull(afterSeq)` (its `lastFullSeq > afterSeq` check, then `super.requestFull()`). Its `send` maps each push to `PiDesktopStatePush` and drops `state` from deltas, so the IPC payload stays the same. `STATE_PUSH_INTERVAL_MS` moves to `push-scheduler.ts` and is re-exported from `state-push-scheduler.ts` only if existing importers need it; otherwise update the importers.

The existing `state-push-scheduler.spec.ts` and the `delta-state-pushes.spec.ts` e2e tests must still pass unchanged.

### 3. Projects and threads

`phone-projection.ts`:

```ts
export interface PhoneProjection {
  readonly projects: readonly Project[];
  readonly threads: readonly ThreadSummary[];
  /** All projected entries of the open thread, when one is open and listed. */
  readonly transcript?: { readonly thread: string; readonly entries: readonly TranscriptEntry[] };
}
export function projectThreads(
  state: DesktopAppState,
): Pick<PhoneProjection, "projects" | "threads">;
```

`projectThreads` calls `buildThreadSidebarModel(state)` and walks `model.recencyOrder` in order. For each entry:

- `id`: `sessionKey({ workspaceId: entry.workspaceId, sessionId: entry.session.id })`.
- `project_id`: `entry.folderId`.
- `title`, `stage`, `backlog_task`: from `splitStageTitle(entry.session.title)`. `stage` is `stage.toLowerCase()` ("discuss", "design", "build", "pr", "review", "merge", "ready", "done", "merged", "closed"), matching the phone core's `"build"`. Leave `stage` and `backlog_task` out when absent.
- `status`: `entry.session.status` ("idle", "running" or "failed" map one to one to `ThreadStatus`).
- `needs_you`: `threadIndicator(entry) === "waiting"`.

Projects: `model.folders` in order, keeping only folders whose id is the `project_id` of a listed thread, as `{ id: folder.id, name: folder.name }`.

The thread list and title limits of Decision 5 apply here.

`buildThreadSidebarModel` runs in main on each recompute while a phone is connected. The renderer already runs it on every push, so the cost is known to be small.

### 4. Transcript entries, streaming and pages

```ts
export function projectTranscript(
  transcript: readonly TranscriptMessage[],
  status: SessionStatus,
): TranscriptEntry[];
```

Walk the transcript in order. Keep only:

- `kind: "message"` with `role: "user"` -> `EntryKind` "user", text = `item.text`.
- `kind: "message"` with `role: "assistant"` -> "assistant", text = `item.text`. Main's message text holds text parts only (`messageText` in the driver), so thinking blocks are already out. Attachments are not mentioned.
- `kind: "tool"` -> "tool", text = `item.label`, the one-line label the timeline shows (for example `Read package.json`). Fall back to `item.toolName` when the label is empty. No input, output or detail.

Everything else is left out: other message roles (branch and compaction summaries), `custom` (including messages from other threads), `card`, `question`, `pin`, `shell`, `mcp-card`, `activity`, `summary`. `index` counts the kept entries from 0. `streaming` is true for an assistant entry that is the last kept entry while `status` is "running", and for a tool entry whose `status` is "running"; otherwise false. Entry text is trimmed by Decision 5.

Pages hold at most `PAGE_SIZE = 50` entries:

- The snapshot's `transcript` is the newest page: it ends at the last entry and starts at `max(0, count - 50)`, then shrinks from the oldest end until the snapshot fits (Decision 5).
- `page_request { thread, before }` is answered only when `thread` is the open thread's id and `before >= 1`. `before` larger than the count is treated as the count. The page ends at `before - 1`, starts at `max(0, before - 50)`, and shrinks from the oldest end until the `transcript_page` fits. Any other `page_request` gets no answer.

### 5. The plaintext limit

Constants in `phone-projection.ts`: `MAX_PLAINTEXT_BYTES = 65519`, `PAGE_SIZE = 50`, `MAX_THREADS = 100`, `LIST_BUDGET_BYTES = 32768`, `TITLE_MAX_CHARS = 120`, `ENTRY_MAX_BYTES = 8192`, `TRIMMED_SUFFIX = " [trimmed]"`.

- `messageBytes(message: Message): number` is `Buffer.byteLength(JSON.stringify(message), "utf8")`. Spike 4 shows the bridge's serde output is never longer.
- Titles and project names: cut to the first 120 code points (`Array.from(text).slice(0, 120).join("")`), so a surrogate pair is never split.
- Thread list: add threads in recency order while there are fewer than 100 and the JSON of `{ projects, threads }` (with the projects those threads need) stays at or under 32768 bytes. Stop at the first thread that does not fit.
- Entry text: when `Buffer.byteLength(text) > 8192`, keep the longest prefix of whole code points whose UTF-8 length is at most 8192, and append `" [trimmed]"`.
- Pages: shrink from the oldest end until the whole message fits. A page may end up empty (then `start` equals the page's end); the phone can still page back from it.
- Changes: when the `state_change` built for a push does not fit, send `state_snapshot` built from the same projection with the same `seq` instead. The snapshot is always applied, so the next change's `base` stays right.
- `command_result` errors are short fixed texts, so they always fit.

### 6. The phone view

```ts
export interface PhoneViewHost {
  snapshot(): DesktopAppState;
  subscribe(listener: (state: DesktopAppState) => void): () => void;
  subscribeToExtensionUi(listener: (update: SessionExtensionUiUpdate) => void): () => void;
  getThreadTranscript(sessionRef: SessionRef): Promise<readonly TranscriptMessage[] | undefined>;
  send(message: Message): void;
  readonly commands: PhoneCommandHost;
}
export class PhoneView {
  constructor(
    host: PhoneViewHost,
    clock?: Pick<
      PushSchedulerOptions<PhoneProjection, PhoneChange>,
      "now" | "setTimer" | "clearTimer"
    >,
  );
  receive(message: Message): void;
  dispose(): void;
}
export type PhoneChange = Omit<StateChange, "seq" | "base">;
export function diffProjection(
  previous: PhoneProjection,
  next: PhoneProjection,
): PhoneChange | undefined;
```

- The constructor subscribes to `host.subscribe` and `host.subscribeToExtensionUi`. Each call runs `refresh()`. `dispose()` unsubscribes and disposes the scheduler.
- `refresh()` builds `projectThreads(host.snapshot())`. When a thread is open and listed, it awaits `host.getThreadTranscript(ref)` and adds `transcript` from `projectTranscript(transcript, session.status)`. Only the newest `refresh()` may call `scheduler.update` (keep a counter; an older one that resolves later is dropped).
- `receive(subscribe { thread })`: set the open thread to the `SessionRef` whose `sessionKey` is `thread`, when that thread is listed; otherwise no thread is open. Then `scheduler.requestFull()` and `refresh()`.
- `receive(page_request)`: answer from the transcript of the last projection passed to `update` (Decision 4) with `host.send`, at once.
- `receive(command)`: `host.send(result)` for the result of `handlePhoneCommand(message.content, host.commands)` when it returns one.
- Other messages are ignored.
- The scheduler is `PushScheduler<PhoneProjection, PhoneChange>` with `diff: diffProjection`. Its `send` turns a full push into `state_snapshot` (with the newest page) and a delta into `state_change`, or into a snapshot when the change does not fit (Decision 5).
- `diffProjection` returns `undefined` when nothing differs. Otherwise:
  - `projects` when the project list differs.
  - `threads`: every thread that is new or whose summary differs.
  - `removed_threads`: ids in `previous` that are not in `next`.
  - `thread_order`: the full list of `next` ids, only when it differs from what the phone gets by dropping the removed ids from the old order and appending new ids at the end.
  - `transcript`: when both have a transcript for the same thread and the entries differ, `{ thread, start, entries: next.entries.slice(start) }`, where `start` is the first index whose entry differs (index, kind, text or streaming) or the shorter length. When the open thread changes, `subscribe` already forces a snapshot.
- Opening a thread on the phone never calls anything that changes selection or view: the view only reads `snapshot()` and `getThreadTranscript`.

`DesktopAppStore` gets `getThreadTranscript(sessionRef)`: `await this.initialize()`, return `undefined` when the session is not in state, else `await this.ensureTranscriptLoaded(sessionRef)` and return the cached transcript (or `[]`).

`RemoteBridgeOwner` changes:

- Remove `PLACEHOLDER_SNAPSHOT` and its comment.
- New option `phone?: { connected(): void; disconnected(): void; received(message: Message): void }`.
- On the `phone` output call `connected()` or `disconnected()`. On `received`, `JSON.parse` the text as `Message` and call `received`. When the child exits or is stopped while a phone was connected, call `disconnected()`.
- New method `sendToPhone(message: Message): void`: posts `{ type: "input", input: { type: "send", content: { message: JSON.stringify(message) } } }` to the child, when there is one.

`main.ts` keeps one `PhoneView | undefined`. `connected()` disposes any old view and makes a new one with a host built from the store and `remoteBridge.sendToPhone`. `disconnected()` and app quit dispose it. `received()` calls `view.receive`.

### 7. Commands

`request-validation.ts` gets, built from `expectRecord`, `expectNonEmptyString` and `expectString`:

```ts
export function expectPhoneCommand(value: unknown): {
  readonly id: string;
  readonly thread: string;
  readonly action: ThreadAction;
};
```

It accepts `action` `{ type: "send" | "steer" | "queue", content: { text: string } }` and `{ type: "stop" }` and throws `TypeError` for anything else.

`phone-commands.ts`:

```ts
export interface PhoneCommandHost {
  snapshot(): DesktopAppState;
  sendBlock(sessionRef: SessionRef): string | undefined;
  submit(
    sessionRef: SessionRef,
    text: string,
    deliverAs: "steer" | "followUp" | undefined,
  ): Promise<unknown>;
  stop(sessionRef: SessionRef): Promise<unknown>;
}
export function handlePhoneCommand(raw: unknown, host: PhoneCommandHost): Message | undefined;
```

Order of checks, stopping at the first failure:

1. `raw` is a record whose `id` is a non-empty string. If not, return `undefined` (nothing to answer).
2. `expectPhoneCommand(raw)`. On `TypeError` answer its message.
3. Find the session whose `sessionKey` equals `thread` in `snapshot().workspaces`. None: "Unknown thread". `archivedAt` set: "The thread is archived".
4. For send, steer and queue: `text.trim()` is empty: "The message is empty". It starts with `/` or `!`: "Commands cannot be sent from the phone". `host.sendBlock(ref)` returns a text: answer that text.
5. Hand it on without awaiting: send -> `submit(ref, text, undefined)`, steer -> `submit(ref, text, "steer")`, queue -> `submit(ref, text, "followUp")`, stop -> `stop(ref)`. Log a rejection with `console.error("[phone] command failed", error)`. Answer `{ type: "command_result", content: { id, ok: true } }`.

Failures answer `{ type: "command_result", content: { id, ok: false, error } }`.

Why refuse `/` and `!`: slash commands and `!` shell commands need a window (an extension command may change selection) and the phone has none. Sending them as plain text would surprise the user. A later task can add them.

The host in `main.ts`: `snapshot` -> `store.snapshot()`, `sendBlock` -> a new `store.phoneSendBlock(ref)` that returns the composer's MCP send block text (`mcpSendBlock`), `submit` -> a new `store.submitPhoneMessage(ref, text, deliverAs)`, `stop` -> `store.cancelCurrentRun(ref)`. These run outside the window action queue, like the window's ordinary prompt and Stop.

`submitPhoneMessage` in `app-store-composer.ts` calls `submitComposerToSession(store, sessionRef, text, [], { deliverAs, userSubmit: true, sentFrom: "phone" })`. In `submitComposerToSession`, the new option `sentFrom` means:

- No queued edit: `editingState` is `undefined`, as for `cardText`.
- Queue path: do not clear the composer draft, attachments or edit state, and do not call `persistComposerAttachments`. The queued message gets `sentFrom: "phone"` and goes to the end of the queue with the requested mode.
- Idle path: `sendMessageToSession(..., { restoresArchived: false, keepsComposer: true, sentFrom: "phone" })`. `sendMessageToSession` passes `sentFrom` to `appendUserMessage` (the optimistic row) and to `driver.sendUserMessage`.
- Error path: do not write the draft, attachments or edit state back. Return `store.withSessionError(sessionRef, error)` so the error shows in the thread.

Every other rule of a user's submit applies unchanged, including the question handling of `composerDelivery`.

### 8. The "Sent from phone" mark

Types in `packages/session-driver`:

- `SessionMessageInput.sentFrom?: "phone"`, `SessionQueuedMessage.sentFrom?: "phone"`, `SessionTranscriptMessage.sentFrom?: "phone"`.
- `export const SENT_FROM_CUSTOM_TYPE = "pi-gui.sent-from";` in `transcript.ts`, exported from the index.

Driver (`packages/pi-sdk-driver`):

- Wherever the driver copies `literal` from an input or a queued message into another object, copy `sentFrom` too.
- `ManagedSessionRecord` gets `nextUserSentFrom?: "phone"` and `userSentFrom?: "phone"`. `sendReadyMessage` sets `record.nextUserSentFrom = input.sentFrom` before it starts the prompt.
- In `handleAgentEvent`, on `message_start` of a user message: `record.userSentFrom = queuedMessage?.sentFrom ?? record.nextUserSentFrom`, then clear `nextUserSentFrom`. `queuedMessage` is the one `takeStartingQueuedMessage` or `reconcileQueuedMessagesForStartedUserMessage` found.
- On `message_end` of a user message, synchronously and before returning: when `record.userSentFrom === "phone"`, call `session.sessionManager.appendCustomEntry(SENT_FROM_CUSTOM_TYPE, { device: "phone" })`, then clear `userSentFrom`. Spike 1 proves the user message is then the marker's child.
- `transcriptFromSession`: collect the ids of entries in `getBranch()` whose parent is a `custom` entry with `customType` `SENT_FROM_CUSTOM_TYPE`. A user message item whose `sourceMessageId` is in that set gets `sentFrom: "phone"`.

Main:

- `appendUserMessage` and `appendQueuedUserMessage` (and any other place that builds a user row from a `SessionQueuedMessage`) copy `sentFrom` onto the row.
- `timelineFromDriverTranscript` passes the field through unchanged (it already returns non-tool items as they are).

Renderer, `timeline-item.tsx`: a user row with `item.sentFrom === "phone"` shows `<div className="timeline-item__scheduled-origin" data-testid="sent-from-phone">Sent from phone</div>` in the user stack, where the scheduled task label goes. A row never shows both: the scheduled label wins.

### 9. The interactive test phone

`crates/pi-remote-node/examples/test_phone.rs` gets `--interactive`:

- After the handshake it does not send `subscribe` by itself. It prints `PHONE_READY` once the session is open.
- A thread reads stdin lines and passes them to the socket loop through a channel. Each line is the JSON of one `Message`; the phone encrypts and sends it. An unparsable line fails with `PHONE_FAIL`.
- It prints `PHONE_MSG <json>` for each decrypted message and keeps running until stdin closes or the timeout passes. `--timeout-ms` defaults to 30000 as today; tests pass a larger one.
- Without `--interactive` it behaves as today.

`apps/desktop/tests/helpers/remote-bridge.ts` gets:

```ts
export interface InteractivePhone {
  send(message: Message): void;
  /** The first message not yet taken that matches; rejects after timeoutMs (default 30000). */
  next(match: (message: Message) => boolean, timeoutMs?: number): Promise<Message>;
  close(): Promise<void>;
}
export function startInteractivePhone(options: {
  payload: string;
  identity: TestPhoneIdentity;
  pair: boolean;
}): Promise<InteractivePhone>;
```

`startInteractivePhone` resolves after `PHONE_READY`. Tests wait on messages, never on a fixed delay.

### 10. Docs

`docs/remote-architecture.md` gets a section "## Desktop remote API" after "## Desktop bridge": the phone view, what the projection holds and leaves out, the limits, the commands, and the mark, with a link to this change's design.

## Review bar

What the checks prove:

- The projection's projects, threads and fields, and that `needs_you` equals the sidebar's waiting indicator, for own cards, child cards, Done threads and workflow leads.
- Push rules with a fake clock: a snapshot after every `subscribe` (one shared snapshot for subscribes that come while a push waits), the open thread's transcript after a slow, failed or returning read, numbered changes with the right `base`, the 50 ms batching, only changed parts in a change, no push for a state that changes nothing, extension UI updates reaching the phone.
- Transcript entries: kinds kept and left out, Tool text, streaming flags, paging newest first and its end.
- The plaintext limit for titles, the thread list, entry text, pages and an oversize change.
- Command validation and the mapping of send, steer, queue and stop, and that an invalid command makes no call.
- The mark: written next to the user message for idle and steered phone messages, read back from the file, and absent from the model's context.
- On the real Electron surface through a real local relay and the Rust test phone: the thread list and a live change, a new snapshot on a new `subscribe`; opening, paging and streaming a thread while the window keeps its thread; send, steer, queue and stop reaching a real pi run; the desktop composer's draft, attachment and open queued-message edit kept; invalid commands changing nothing; the mark shown live and after a restart.
- No declaration under a generated type's name, and no hand-written copy of a generated object type that has 3 or more properties or a snake_case property. The generated types match Rust.

What they leave out (accepted risks):

- The 50 ms interval on the real surface. It is proved with a fake clock only; the e2e tests wait for messages, not for times.
- The MCP send block for phone messages. The phone uses the composer's own `mcpSendBlock` text; no scenario raises an MCP card.
- A phone message while a question card is open. It follows the composer's rule; cards from the phone are TASK-360.9.
- The mark for a steered message on the real surface. The driver test covers it; the e2e test checks an idle send.
- Lone UTF-16 surrogates in text. The bridge's serde would refuse such JSON and drop the message.
- The phone core's handling of these messages. `crates/pi-remote-core` tests cover its side with the same types.
- Cost of rebuilding the sidebar model in main for many threads.

- (Review fix round 1) A hand-written copy of a generated object type with two generic fields and no snake_case field, such as `Project` (`id`, `name`) or `VersionRange` (`min`, `max`). The guard cannot tell such a copy from the many unrelated desktop types of the same shape.
- (Review fix round 1) A frame that does not decode as a protocol `Message` on the real path. The protocol's own tests cover that the session closes.

## Size

The change has 13 scenarios after review fix round 1, one over the limit of 12. It stays one change: it is built and in review, and the added scenario is a regression check of the same phone view. Splitting now would only move finished code between pull requests.

## Risks / Trade-offs

- Messages from other threads (`custom` items, such as a worker's report to its lead) are left out of the phone transcript. The phone then shows an assistant reply without what it answered. Showing them needs a decision on how they look; it is a candidate follow-up task.
- Slash and `!` commands are refused from the phone.
- The phone lists at most 100 threads, and fewer when titles are very long. Older threads are not reachable from the phone until TASK-360.13.
- Moving `thread-groups.ts`, `stage-title.ts` and `workflow-progress.ts` into `contracts/` touches about 20 import sites. The move is mechanical and the existing unit tests cover all three modules.
- Making the window scheduler generic touches tested code. Its unit test and the delta-state-pushes e2e tests must pass unchanged.

## Review fix round 1

The reviewer's 10 findings on PR #150 (at `bdbc53fd`) were checked against the code and the reviewer's scratch tests in `/tmp/pi-150-review.jguuDR/head/apps/desktop/tests/unit/review-repro.spec.ts`. All 10 are accepted. The step-by-step fix plan is in `tasks.md`, section "Review fix round 1" (R1.1 to R1.11). These decisions replace the matching parts of Decisions 6, 7 and 1 above:

- Subscribe (finding 1): `receive(subscribe)` calls `scheduler.reset()`, not `requestFull()`. A push that waits for the old open thread is dropped, so the snapshot is always built after the subscribe.
- Several subscribes (finding 2): subscribes that come while a push waits share one snapshot that reflects the last one. One snapshot per subscribe would send snapshots for threads the phone has already left. The phone core clears its resync state on any snapshot, so it never waits for a second one. The requirement text now says this; the code already did it.
- The open thread's transcript coming back (finding 3): `diffProjection` returns `RESEND_SNAPSHOT` when the new projection has a transcript and the last sent one has none or one for another thread, for example after the thread was archived and unarchived or dropped out of the list. The scheduler then sends a `state_snapshot` with the change's `seq`, as Decision 5 already does for a change that does not fit. A snapshot replaces the phone's entries, so no stale entries stay.
- A failed transcript read (finding 4): the push goes out without a transcript. The next successful read then comes as a snapshot by the rule above.
- Command ids (finding 5): an id longer than 128 characters gets no answer, like a missing id. With ids of at most 128 characters (at most 512 bytes) and the short fixed or validator error texts, a `command_result` always fits. The phone core makes ids `c1`, `c2` and so on.
- Malformed commands (finding 6): a frame that does not decode as a protocol `Message` closes the session in the bridge before main sees it (`pi-remote-protocol` `Session::decrypt`, the bridge's `drop_session`). That is the protocol's existing rule, so the requirement now states it, and `ok: false` is promised only for commands that decode. A phone built on the shared Rust types cannot send a command that does not decode. Main keeps its shape checks, because it receives JSON text.
- Tests (findings 7 and 8): the extension UI step changes state without a state emit, and the size test gets a short-title fixture that reaches the 100-thread cap before the byte budget.
- Copies of wire types (finding 9): the guard also compares property-name sets, for generated object types with 3 or more properties or a snake_case property. It found one real copy, the return type of `expectPhoneCommand`, which becomes `Extract<Message, { type: "command" }>["content"]`. Spike: `/tmp/spike-360-5/shape-scan.mjs` on this worktree found that one collision with 3 or more properties; all other equal shapes had one or two generic fields (`text`, `version`, `id`/`name`, `min`/`max`).
- Archiving in e2e tests (finding 10): the tests archive from the sidebar with `archiveFromSidebar`, as `apps/desktop/tests/AGENTS.md` requires.

Contract changes, for `amend_contract`:

- Reworded requirement "The phone gets a snapshot for every subscribe and numbered changes after it", and scenario "Every subscribe gets a snapshot, and changes are numbered and batched" gains the subscribes at 410 and 420 ms.
- Reworded requirement "The phone opens a thread and pages its transcript without changing any window" (unreadable transcript, return as a snapshot), and a new scenario "Slow, failed and returning transcript reads never leave the phone with a wrong transcript".
- Scenario "Every message fits the plaintext limit" gains the short-title fixture for the 100-thread cap.
- Reworded requirement "Phone commands are checked like window requests" (frames that do not decode, id length), and scenario "Phone commands are checked and an invalid one changes nothing" gains the empty thread, the 128-character id and the 129-character id.
- Scenario "The desktop uses only the generated protocol types" gains the property-set check.

## Review fix round 2

The reviewer's second pass at `65b08999` closed the 10 findings of round 1 and raised 2 new ones on lines the fixes changed. Both are accepted. The steps are in `tasks.md`, section "Review fix round 2" (R2.1 to R2.3). Neither changes the contract.

- Command ids (finding 1): the requirement says a command whose id has 1 to 128 characters gets one result, and an id of one space has 1 character. The id is the phone's opaque token: main only echoes it. So the code changes, not the contract. An id counts as missing only when it is the empty string, and `expectPhoneCommand` keeps the id as sent, without trimming. Clarifying the spec to reject whitespace-only ids would add a rule nobody needs, so it was not chosen.
- Quoted keys (finding 2): the guard compared the spelling of each key. `"seq"`, `'seq'` and `seq` name the same property, so the guard now reads the key's value (`name.text`) for identifier, string, number and template keys. The review bar already speaks of property names, so it stays as it is.
