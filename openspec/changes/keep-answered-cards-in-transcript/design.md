# Design

## Context

See proposal.md for why. What the code does today:

- Every `ctx.ui.confirm` and `ctx.ui.select` of every extension goes through one function: `createDialogPromise` in `createExtensionUiContext` in `packages/pi-sdk-driver/src/session-supervisor.ts`. It gives the request a `requestId`, emits a `hostUiRequest` event, and waits for `respondToHostUiRequest`, the run's or extension's `signal`, or a timeout.
- The cards that call it are: `ask_user`, `set_stage` (design approval with tabs, plan approval), the merge card (`offerMerge`), the archive card (`agent_settled` handler), the setup offer (`offerSetup` in `before_agent_start`), `lifecycle_setup`, `backlog_init` and `switch_task_kind`, all in `plugins/lifecycle/extensions/lifecycle.ts`. Other extensions and MCP sign-in use the same path. The merge and archive cards are asked after the run settled, outside any tool call, so a record cannot hang off a tool row.
- The renderer answers with `{ value }` (an option), `{ confirmed: true }` (Confirm), or `{ cancelled: true }` (Dismiss on a choice, Cancel on a confirmation). See `apps/desktop/src/features/extensions/question-card.tsx`.
- The main process also closes questions with a bare `{ cancelled: true }`: for a typed reply (`closePendingQuestions` from `app-store-composer.ts`), for Stop (`cancelCurrentRun`, before it stops the run), for archiving (`archiveThreads` in `app-store-workspace.ts`) and when no window shows the thread (`cancelPendingDialogsWithoutVisibleWindow`). Today the runtime cannot tell these apart.
- The driver also resolves every pending request as cancelled when it closes, reloads or rebinds a session (`cancelPendingHostUiRequests`).
- Extension cards already work as session data: an extension writes a `pi-gui.card` custom entry; `transcriptFromSources` in `session-supervisor-utils.ts` projects it into a `card` transcript item; a keyed card keeps the place of its first write and shows its latest write; the live path (`transcriptItemAppended` in `apps/desktop/electron/conversation/app-store-timeline.ts`) replaces an item with the same id in place, and places a card before a reply that is still streaming (`isCardEntryItem`).

## Goals / Non-Goals

**Goals:**

- One recording point that covers every question card, from any extension, with no change to the lifecycle plugin.
- Make it hard for a future card to skip the record: no card opts in, and the checks fail when a second answer path or an unclassified request kind appears.
- The session file is the only store of the record, so restart, reload, disk tail and `read_thread` all see it.

**Non-Goals:**

- No record for text prompts (`input`, `editor`). They are modals, not question cards.
- No change to the `ask_user` tool row. It still shows next to the record.
- No change to what any card asks or to the text any tool returns to the model.

## Decisions

### 1. The driver records in `createDialogPromise`, as `pi-gui.question` custom entries

`createDialogPromise` is the only place where a request waits for the user's answer: it is the only writer of `record.pendingHostUiRequests` (one `.set(` call in the driver source), and `respondToHostUiRequest` resolves only requests in that map. Recording there needs no help from any card.

One shared function decides what a question card is: `questionOf(request: HostUiRequest): QuestionRecordQuestion | undefined` in `packages/session-driver`. It switches over every `HostUiRequest` kind with a `never` check in the default branch, so adding a request kind fails `pnpm typecheck` until someone decides whether it is a question. The renderer's `isQuestionDialog` (which decides card or modal) becomes `questionOf(dialog) !== undefined`, so the app cannot draw a card that the driver does not record. `createDialogPromise` calls `questionOf` on the request it creates; no caller passes anything.

For a request that `questionOf` calls a question and that is actually shown (not returned early for an aborted signal or while extensions bind), the driver appends a custom entry of type `pi-gui.question` to the session manager that asked, right after it emits the request, and queues the item through the same event queue (`queueDriverEvents`), so main always sees the request before the record:

```json
{ "requestId": "<id>", "question": { "kind": "select", "title": "...", "options": ["A", "B"] } }
{ "requestId": "<id>", "question": { "kind": "confirm", "title": "...", "message": "...", "tabs": [{ "label": "...", "markdown": "..." }] } }
```

When the dialog promise settles, it appends a second entry `{ "requestId": "<id>", "outcome": <outcome> }`. After each append it emits `transcriptItemAppended` with the merged item, because `sessionManager.appendCustomEntry` does not emit pi's `entry_appended` event (checked in `agent-session.js`: only `pi.appendEntry` emits it).

Why here: it is the one place every card passes through, and the supervisor already writes to `session.sessionManager` directly (session info, model and thinking changes). It uses pi's public `SessionManager` API only, so `pi-sdk-driver` stays thin.

Alternatives considered:
- Record in the lifecycle plugin with `pi.appendEntry`. Rejected: it covers only the lifecycle cards and needs a change at nine call sites.
- Record in the main process (`app-store`). Rejected: main has no write access to the session file, and a second store would drift from the transcript.
- Write one entry at close time only. Rejected: a merge or archive card can stay open while the user starts new runs, so the record would land after later messages, not where it was asked.

### 2. Projection follows keyed cards

`transcriptFromSources` turns `pi-gui.question` entries into a new transcript item kind `question` with id `question:<requestId>`. The asked entry fixes its place. The outcome entry with the same `requestId` fills in `outcome` without moving it. `transcriptFromSession` takes the set of request ids that are still open (default: empty). An asked entry with no outcome entry gets outcome "closed" unless its id is in that set; then it has no outcome. `getTranscript` passes the keys of `record.pendingHostUiRequests` for a live session, on both its in-memory and its disk-tail path; `readTranscriptFromDisk` passes none. An outcome entry with no asked entry before it (for example cut off by a compaction) and any malformed entry are skipped silently: these entries are written by the host, not by extension authors, so there is no error row. `isCardEntryItem` also returns true for `question` items, so the live path updates the record in place and places it before a reply that is still streaming, exactly like a keyed card.

### 3. Outcomes and close reasons

The cancelled variant of `HostUiResponse` gets an optional `reason: "dismissed" | "reply" | "stopped"`. No reason means "closed without an answer". This makes the safe label the default: a close path that forgets to pass a reason is never shown as the user's own choice.

| How the question closed | `select` outcome | `confirm` outcome |
| --- | --- | --- |
| `{ value }` | picked that option | - |
| `{ confirmed: true }` | - | picked "Confirm" |
| `{ confirmed: false }` | - | picked "Cancel" |
| cancelled, reason `dismissed` (button click) | dismissed | picked "Cancel" |
| cancelled, reason `reply` | reply | reply |
| cancelled, reason `stopped` | stopped | stopped |
| cancelled with no reason, signal abort, timeout | closed | closed |

Senders: the renderer's Dismiss and Cancel buttons send `reason: "dismissed"`, and `expectHostUiResponse` keeps a reason only when it is `"dismissed"`. The main process passes `"reply"` for a typed reply and `"stopped"` for Stop. Archive, hidden window and driver-side bulk cancels pass none.

The signal is not mapped to "stopped": the merge card's own signal aborts when a new run starts, not on Stop. Stop already closes questions with reason `stopped` before it aborts the run, so the record is right for Stop either way.

Outcome labels, used by the timeline and by `read_thread`: the option's text, "Dismissed", "Answered by typed reply", "Closed because the run stopped", "Closed without an answer".

### 4. When no outcome is written

The driver skips the outcome entry when the session record is already closed (`record.closed`), because the session file is being released. It still writes it for a reload or a rebind, to the session manager that asked. A record without an outcome entry that is not open (the app quit with the card open, or the session closed) is projected as "closed" (decision 2). The live `transcriptItemAppended` is emitted only when the session manager that asked is still the record's current one, so it never lands in another thread's timeline.

### 5. Open questions are not drawn twice

While a question is open, the live card shows it. A `question` item without an outcome is open, and the timeline draws nothing for it. The item exists from the moment of asking, so its place is fixed, but it is drawn only once its outcome arrives. The driver decides open or closed, not the renderer: the renderer's `pendingDialogs` drop a card one IPC round trip before the outcome arrives, which would flash a wrong label. Hiding open records also keeps existing tests that look up a card's title text from matching two elements.

### 6. The record in the timeline

A new `QuestionRecord` component in `apps/desktop/src/features/conversation/`. Collapsed: a button with `aria-expanded="false"` showing the heading (first line of the title, from `splitQuestionTitle`) and the outcome label. Expanded: the context (rest of the title) and, for a confirmation, the message, as `MessageMarkdown`; for a confirmation with tabs, the tabs instead of the message, using the live card's `QuestionTabs` (exported from `question-card.tsx`); then the option list as plain text items, the chosen one with `aria-current="true"` and a "Chosen" mark. A confirmation lists "Confirm" and "Cancel". The only button is the expand toggle (and tab buttons when expanded).

### 7. The guard

A driver test opens a confirmation, a choice, a text prompt and an editor prompt through the real `ctx.ui`, and checks that exactly the requests `questionOf` accepts got a record, and that those are the confirmation and the choice. It also reads every `.ts` file under `packages/pi-sdk-driver/src` and checks that `pendingHostUiRequests.set(` appears exactly once, in `session-supervisor.ts`. A second answer path, a card that bypasses `createDialogPromise`, or a change that stops recording fails this test.

Two more checks cover the rest of the enforcement claim:
- The unclassified-kind claim is tested, not only stated. A driver test builds the session-driver program with the TypeScript compiler API twice: once as it is (no errors), and once with a host that adds a `{ kind: "unclassified-probe" }` variant to `HostUiRequest` while reading `types.ts`. The second build must report an error in the file that defines `questionOf`. The test fails if the `never` check is removed (spike 6).
- The renderer's card-or-modal choice is tested against `questionOf` for all four dialog kinds. The test also checks that `question-dialogs.ts` calls `questionOf(` and names no kind itself.

Alternative considered: move the pending map and the recorder into their own class with a private map, so the compiler enforces the single path. Rejected for now: it moves about 80 lines of the supervisor for the same guarantee the source check gives.

## Spikes

Run against pi-coding-agent 1.8.0 from the primary checkout, in `/tmp/qrec-spike/spike1.mjs`, outside the worktree.

1. Custom entries are not model context. An in-memory session with user, assistant tool call, two `pi-gui.question` entries, tool result: `buildSessionContext().messages` roles are `user,assistant,toolResult`. `buildContextEntries()` still lists both custom entries in order, so the projection sees them. A record written while `ask_user` waits sits between the tool call and its result without breaking the tool call pairing.
2. Entries written before any conversation are kept. With a file-backed session, two `pi-gui.question` entries appended before any message leave no file. After the first user message the file holds `session, custom, custom, message:user` in order, and `SessionManager.open` on it returns the same entries. So the setup offer, which is asked in `before_agent_start`, is kept.
3. `SessionManager.appendCustomEntry` does not emit `entry_appended` (read `agent-session.js`: only `pi.appendEntry`, boundary drafts, context edits, virtual model state and cache warming emit it). So the driver emits the live item itself.
4. The runtime process forwards `respondToHostUiRequest` parameters as plain data (`runtime-client.ts` `request`), so a new `reason` field reaches the driver. The renderer-to-main IPC rebuilds the response in `expectHostUiResponse`, so that function must copy the reason.
5. Closed sessions are read from the file (`getTranscript` -> `readTranscriptFromDisk` -> `transcriptFromSession`), so a driver test can prove reopen with `closeSession`, `openSession` and `getTranscript`.
6. A type-level guard can be tested with the compiler API (`/tmp/qrec-spike/ts/guard.test.mts`, TypeScript from the primary checkout, Node 26). A small copy of `HostUiRequest` and a `questionOf` with a `never` default compiled with no errors. Adding a `probe` variant through a wrapped `host.readFile` gave exactly one error, in `question.ts`: "Type '{ readonly kind: "probe"; ... }' is not assignable to type 'never'". With the `never` assignment replaced by a plain value, the same test failed, so the check depends on the `never` guard.
7. `read_thread` text comes from `readThreadToolResult` in `app-store-orchestration.ts`. It reaches the owner through `createOrchestrationOwner(host).readThreadToolResult`, and every non-message item gets the role `system`. So a unit test with a fixture host (as in `orchestration-evidence.spec.ts`) can check the exact line `- system: [question] <first line> -> <outcome>`.
8. The renderer already imports runtime helpers from `@pi-gui/session-driver` (`parseShellCommand` in `use-session-composer.tsx`), so `questionOf` can be used from `apps/desktop/contracts/question-dialogs.ts`.

## Risks / Trade-offs

- [The setup offer is asked in `before_agent_start`, before pi saves the user's first message.] -> Its record sits above that message after a reload, and may sit below it while live. Accepted: it is one card, asked once per thread.
- [Session files grow. A design approval stores the proposal, specs and design text again.] -> Accepted. It is the record the user asked for. Tens of KB per approval.
- [An extension could write a fake `pi-gui.question` entry with `pi.appendEntry`.] -> It would only draw a record. Extensions are trusted code and can already draw cards.
- [A future extension could build a question out of something that is not a host dialog, such as a `pi-gui.card` with buttons.] -> Not covered by the guard. Such a card is not a question card today, and `pi-gui.card` entries are already kept in the transcript.
- [A record appears in every thread that asks anything, which may change existing e2e tests that count timeline rows.] -> The implementer runs the affected core suites listed in tasks.md.
