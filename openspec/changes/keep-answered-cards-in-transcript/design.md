# Design

## Context

See proposal.md for why. What the code does on the base branch `jk`:

- Every `ctx.ui.confirm` and `ctx.ui.select` of every extension goes through one function: `createDialogPromise` in `createExtensionUiContext` in `packages/pi-sdk-driver/src/session-supervisor.ts`. It gives the request a `requestId`, stores a resolver in `record.pendingHostUiRequests`, emits a `hostUiRequest` event, and waits for `respondToHostUiRequest`, the run's or extension's `signal`, or a timeout.
- The cards that call it are: `ask_user`, `set_stage` (design approval with tabs, plan approval), the merge card (`offerMerge`), the archive card (`agent_settled` handler), the setup offer (`offerSetup` in `before_agent_start`), `lifecycle_setup`, `backlog_init` and `switch_task_kind`, all in `plugins/lifecycle/extensions/lifecycle.ts`. Other extensions and MCP sign-in use the same path. The merge and archive cards are asked after the run settled, outside any tool call, so a record cannot hang off a tool row.
- The renderer answers with `{ value }` (an option), `{ confirmed: true }` (Confirm), or `{ cancelled: true }` (Dismiss on a choice, Cancel on a confirmation). The main process also closes questions with `{ cancelled: true }`: for a typed reply, for Stop, for archiving, and when no window shows the thread. The driver resolves every pending request as cancelled when it closes, reloads or rebinds a session.
- Extension cards already work as session data: an extension writes a `pi-gui.card` custom entry; `transcriptFromSources` in `session-supervisor-utils.ts` projects it into a `card` transcript item; a keyed card keeps the place of its first write and shows its latest write; the live path (`transcriptItemAppended` in `apps/desktop/electron/conversation/app-store-timeline.ts`) replaces an item with the same id in place, and places a card before a reply that is still streaming (`isCardEntryItem`).

## Goals / Non-Goals

**Goals:**

- One recording point that covers every question card, from any extension, with no change to the lifecycle plugin and no code in any card.
- The session file is the only store of the record, so restart, reload and disk tail all see it.
- As little code as covers this. Fragile guards for rare cases are left out on purpose (see Known limits).

**Non-Goals:**

- No record for text prompts (`input`, `editor`). They are modals, not question cards.
- No reason for a close without an answer. Dismiss, a typed reply, Stop, abort, timeout and archive all read "Not answered".
- No tabs in the record. The live approval card keeps its tabs.
- No `read_thread` text for a record. `read_thread` shows nothing for it, like a pin.
- No change to the `ask_user` tool row, to what any card asks, or to the text any tool returns to the model.

## Decisions

### 1. The driver records in `createDialogPromise`, as `pi-gui.question` custom entries

`createDialogPromise` stays as it is on `jk`, with `record.pendingHostUiRequests`. The `PendingDialogs` class from the review rounds is removed. It existed to make the single wait path checkable by a static guard. Without that guard it is 108 lines and three test-fixture changes for no behaviour, and the inline version on `jk` is shorter.

Inside `createDialogPromise`, the driver builds the request once and asks `questionOf(request)` whether it is a question card. `questionOf` lives in `packages/session-driver/src/transcript.ts` and is the only definition of a question card. Its `switch` lists every `HostUiRequest` kind, with a `never` assignment in the `default` branch. So adding a request kind fails `pnpm typecheck` until someone decides whether it is a question. The renderer's `isQuestionDialog` (card or modal) also calls `questionOf`, so the app does not keep a second list of kinds. No caller of `createDialogPromise` passes anything for the record.

For a question, the driver writes two custom entries of type `pi-gui.question` to the session manager that asked:

```json
{ "requestId": "<id>", "question": { "kind": "select", "title": "...", "options": ["A", "B"] } }
{ "requestId": "<id>", "question": { "kind": "confirm", "title": "...", "message": "..." } }
{ "requestId": "<id>", "outcome": { "type": "picked", "option": "B" } }
```

The asked entry is written right after the request is emitted. The outcome entry is written when the dialog settles. After each write the driver queues `transcriptItemAppended` with the merged item through `queueDriverEvents`, because `sessionManager.appendCustomEntry` does not emit pi's `entry_appended` event (spike 3). The live event is queued only when the session manager that asked is still the record's current one.

The answer always comes first. On a response, an abort or a timeout, the driver resolves the dialog promise (and, on abort, emits `dismiss`) before it writes the outcome. Each write runs inside one `try`/`catch` that logs a warning, so a failed write never blocks or loses the user's answer. If the asked write failed, no outcome is written for that request. The outcome entry still lands before the extension's next line runs, because `appendCustomEntry` is synchronous and the awaiting code runs in a later microtask.

The driver skips both writes when the session record is already closed (`record.closed`), because the session file is being released.

Alternatives considered:

- Record in the lifecycle plugin with `pi.appendEntry`. Rejected: it covers only the lifecycle cards and needs a change at nine call sites.
- Record in the main process (`app-store`). Rejected: main has no write access to the session file.
- Write one entry at close time only. Rejected: a merge or archive card can stay open while the user starts new runs, so the record would land after later messages.

### 2. Projection

`transcriptFromSources` turns `pi-gui.question` entries into a transcript item of kind `question` with id `question:<requestId>`. The asked entry fixes the item's place. The outcome entry with the same `requestId` fills in `outcome` without moving it. Saved data is rebuilt from known fields only:

- a question is `{ kind: "select", title, options }` (options all strings) or `{ kind: "confirm", title, message }`; anything else is skipped;
- an outcome is `{ type: "picked", option }` (option a string) or `{ type: "closed" }`; anything else counts as no outcome;
- extra fields, such as `tabs` written by an earlier build, are dropped.

`transcriptFromSession` takes the set of request ids that are still open. An asked entry with no outcome gets `{ type: "closed" }` unless its id is in that set. `getTranscript` passes the keys of `record.pendingHostUiRequests` for a live session, on both its in-memory and disk-tail paths; a closed session passes none. `isCardEntryItem` returns true for `question` items, so the live path updates the record in place, like a keyed card.

### 3. Outcomes

`QuestionRecordOutcome` is `{ type: "picked"; option: string } | { type: "closed" }`. `questionOutcome(response)` maps:

| Response                              | Outcome            |
| ------------------------------------- | ------------------ |
| `{ value }`                           | picked that option |
| `{ confirmed: true }`                 | picked "Confirm"   |
| `{ confirmed: false }`                | picked "Cancel"    |
| `{ cancelled: true }`, abort, timeout | closed             |

The live confirmation card's Cancel button sends `{ confirmed: false }` instead of `{ cancelled: true }`. That is the only way the record can say "Cancel" without a reason field. The extension's `confirm` call returns `false` for both, so nothing changes for extensions. Dismiss on a choice still sends `{ cancelled: true }`.

The label in the timeline is the option's text, or "Not answered" for `closed` (`questionOutcomeLabel` in `apps/desktop/contracts/question-dialogs.ts`).

### 4. Open questions are not drawn twice

While a question is open, the live card shows it, and the timeline draws nothing for its record. `buildDisplayTimelineItems` drops a `question` item that has no outcome, or whose `requestId` is in the open questions of the same render (`openQuestionIds`, built from the thread's `pendingDialogs` with `isQuestionDialog`). The second rule is needed because main publishes the transcript and the dialog state on separate channels: without it, a record could show next to its still-open card for one render. The item exists from the moment of asking, so its place is fixed.

### 5. The record in the timeline

`QuestionRecord` in `apps/desktop/src/features/conversation/question-record.tsx`. Collapsed: a toggle button with `aria-expanded="false"`, holding the heading (first line of the title, from `splitQuestionTitle`, test id `question-record-heading`) and the outcome label (test id `question-record-outcome`). Expanded (test id `question-record-body`): the context (rest of the title) and, for a confirmation, the message, as `MessageMarkdown`; then the options as plain list items, the chosen one with `aria-current="true"` and a "Chosen" mark. A confirmation lists "Confirm" and "Cancel". The toggle is the only button.

### 6. `read_thread`

`transcriptText` in `app-store-orchestration.ts` returns `""` for a `question` item, in the same branch as `pin` and `mcp-card`. Its exhaustive switch needs a case, and an empty string is the least code. Empty texts are already skipped by `toChildTranscript`.

## Known limits

- A deliberate driver refactor could add a second place that waits for an answer without recording. No test checks that the driver has only one wait path. The behaviour test ("Only questions are recorded") still fails if confirm or select stop being recorded through `ctx.ui`.
- The record does not say why a card closed without an answer: Dismiss, a typed reply, Stop, abort, timeout, archive and app quit all read "Not answered".
- No test proves that `pnpm typecheck` fails for an unclassified request kind. The `never` branch in `questionOf` does it, and spike 6 showed it works.
- An approval card's record keeps the summary message, not the Proposal, Specs and Design tabs.

## Spikes

Run against pi-coding-agent 1.8.0 from the primary checkout, outside the worktree.

1. Custom entries are not model context (`/tmp/qrec-spike/spike1.mjs`). An in-memory session with user, assistant tool call, two `pi-gui.question` entries, tool result: `buildSessionContext().messages` roles are `user,assistant,toolResult`. `buildContextEntries()` still lists both custom entries in order, so the projection sees them.
2. Entries written before any conversation are kept. With a file-backed session, two `pi-gui.question` entries appended before any message leave no file. After the first user message the file holds `session, custom, custom, message:user` in order, and `SessionManager.open` returns the same entries. So the setup offer, asked in `before_agent_start`, is kept.
3. `SessionManager.appendCustomEntry` does not emit `entry_appended` (read `agent-session.js`). So the driver emits the live item itself.
4. Closed sessions are read from the file (`getTranscript` -> `readTranscriptFromDisk` -> `transcriptFromSession`), so a driver test can prove reopen with `closeSession`, `openSession` and `getTranscript`.
5. A `never` check in `questionOf` fails the typecheck for a new kind (`/tmp/qrec-spike/ts/guard.test.mts`): adding a `probe` variant gave exactly one error, in the `questionOf` file. This is kept as evidence for the code, not as a test.
6. The reviewer's round-1 repro showed that a record write that throws inside the resolver leaves the dialog promise pending (EISDIR, value "unsettled"). The answer-first order with a guarded write (decision 1) fixes it, and the test "a failed record write does not block the answer" covers it.
7. The reviewer's round-1 abort repro showed a record and its live card at the same time when the outcome reached the renderer before the dialog state. The render-time `openQuestionIds` rule (decision 4) fixes it, and the unit test "a question record is not drawn while its card is still open" covers it.

## Risks / Trade-offs

- [The setup offer is asked in `before_agent_start`, before pi saves the user's first message.] -> Its record sits above that message after a reload, and may sit below it while live. Accepted: it is one card, asked once per thread.
- [Session files grow by the size of each question asked.] -> Accepted. Approval records no longer store the tabs, so they grow by the summary only.
- [An extension could write a fake `pi-gui.question` entry with `pi.appendEntry`.] -> It would only draw a record. Extensions are trusted code and can already draw cards.
- [A record appears in every thread that asks anything, which may change existing e2e tests that count timeline rows.] -> The implementer runs the affected core suites listed in tasks.md.
