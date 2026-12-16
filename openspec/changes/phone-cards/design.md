# Design

## Context

See proposal.md for why. This change is the desktop and protocol half; the phone core and the iOS app are TASK-360.26. What the code does today, on `jk` at `58d8c66e`:

- `threadCards(state, ref)` in `apps/desktop/contracts/workflow-cards.ts` lists the cards a thread's view draws. A workflow thread shows its leads' cards (every one except `ask_user` questions meant for the workflow agent), labelled with `subtask`. A lead thread shows none. Answers go to `card.owner`. The window draws only the first question card (`PendingQuestionCard` in `question-card.tsx`).
- A window answer goes through the IPC `answerQuestionCard` -> `expectCardAnswer` -> `answerQuestionCard` in `apps/desktop/electron/conversation/app-store-composer.ts`. Dismiss and Cancel go through the IPC `respondToHostUiRequest` -> `AppStore.respondToHostUiRequest`.
- The phone side lives in `apps/desktop/electron/remote/`: `phone-projection.ts` (pure projection and size rules), `phone-view.ts` (one view per phone connection, numbered pushes through `PushScheduler`, `page_request`), `phone-commands.ts` (checks and hands on commands, answers at once).
- The phone's transcript drops question records (`projectTranscript` keeps only user, assistant and tool rows).
- `needs_you` is `threadIndicator(row) === "waiting"` from the sidebar model. It is already true for a thread with an open card, for a workflow thread whose lead has a card for the user, and false for a lead thread.
- Phone core (`crates/pi-remote-core`): `Mirror` holds the projection; `Model::act` sends commands and keeps their ids in `commands`; the demo host (`demo.rs`) marks "Approve the dark mode design" (`demo-2`) with needs-you but has no card.

## Dependency on TASK-417

TASK-417 "Question content inline in the transcript; the card above the composer only answers", OpenSpec change `inline-question-content`, branch `pi/can-we-simplify-th-e1e72c` (worktree `can-we-simplify-th-e1e72c`), is in build. The user decided that this task builds the phone side on its model.

What this change relies on:

1. `SessionTranscriptQuestion.subtask` and the confirm variant's `QuestionRecordQuestion.tabs` in `packages/session-driver/src/transcript.ts` (TASK-417 decision 5, committed in `cc16e48b`).
2. The driver keeps a confirmation's tabs in its record, also after a reopen (TASK-417 decision 5, `parseQuestionRecordQuestion`, committed in `cc16e48b`).
3. The workflow owner writes a lead's question for the user, and later its outcome, into the workflow thread's own session with the same request id and the subtask (`mirrorLeadQuestions`, `mirrorLeadOutcome`, TASK-417 decisions 6 and 7, not built yet). Without it, the desktop sends a workflow thread's lead card to the phone but no record.
4. The open-record rule of TASK-417 decision 1: a record is open while its request id is a question of `threadCards`. That rule lives in the renderer (`timeline-turns.ts`). This change applies the same rule in main, in `phone-questions.ts`, and does not import renderer code.

Merge order: the implementer merges TASK-417's branch into this branch while TASK-417 is open, and merges `jk` instead once TASK-417 is merged. No rebase. The pull request stays a draft until TASK-417 is in `jk` and `jk` is merged into this branch; the lead holds that gate.

Risk: if TASK-417 renames a field or changes the record's shape before it merges, only `phone-questions.ts` and the fixtures in this change's tests change.

Overlap with TASK-417's files: only `apps/desktop/electron/application/app-store.ts`. TASK-417 changes `handleSessionEvent`, `applyHostUiRequest` and the `WorkflowOwnerHost` wiring there. This change splits `respondToHostUiRequest` and adds the `answerCardFromPhone` wiring. These are different methods, so the overlap is small. This change does not touch `question-card.tsx`, `question-record.tsx`, `timeline-turns.ts`, `App.tsx`, the driver or `transcript.ts`.

## Assumptions tested

Spikes ran in `/tmp/phone-cards-spike`, with a throwaway git worktree of `58d8c66e` whose `node_modules` were links to the primary checkout's.

1. **A real approval card is larger than one phone message, and one tab is too.** `designTabs` on `openspec/changes/archive/2026-12-09-pi-runtime-process` gives "Proposal" 10254 bytes, "Specs (74 scenarios)" 54830 bytes and "Design" 84005 bytes, 149089 bytes in all. As JSON strings they are 1 to 2 percent larger (85202 bytes for "Design"). So "Design" needs at least two pages, and the fixture proves paging inside one section (`/tmp/phone-cards-spike/tabs.mts`). Two other archived changes are 97 KB each; this one is the largest.
2. **A desktop unit test can build the fixture with the lifecycle's own `designTabs`.** A Playwright unit spec under `apps/desktop/tests/unit` imported `../../../../plugins/lifecycle/src/ask` and got the three tabs above, the specs tab with an outline (`/tmp/phone-cards-spike/zz-phone-cards-tabs-spike.spec.ts`, passed).
3. **Today two answers to one card can both act.** A unit spec with the fake host of `composer-submit-recovery.spec.ts`, a running thread and a held queue write: the first `answerQuestionCard` ("A" with "phone text") waits in `deliver`, the card is still pending, so a second call ("B" with "desk text") passes the `pendingDialog` check too. The driver recorded `queue ["phone text"]`, `queue ["desk text"]`, `respond A`, `respond B` (`/tmp/phone-cards-spike/zz-phone-cards-race-spike.spec.ts`, passed). The driver ignores the second response (`session-supervisor.ts` deletes the pending request on the first), but the losing text still reaches the model. So the first-answer rule needs a claim in main.
4. **Request ids are unique across threads.** `createDialogPromise` uses `crypto.randomUUID()` (`session-supervisor.ts`). So a card id is the request id alone.
5. **Project tools exist for the e2e step.** `question-card-toggle.spec.ts` shows a project extension with a scripted provider and tools that ask choices and confirmations and log the answers. `ScriptedReply` can call a tool.

## Decisions

### 1. One reader for card and record content

New file `apps/desktop/electron/remote/phone-questions.ts`. It is the only code on the phone path that reads a dialog's or a record's content. When the record changes (as TASK-417 did), only this file changes.

- `phoneCard(card: ThreadCard): Card`: `id` is `card.dialog.requestId`; `thread` is `sessionKey(card.owner)`; `subtask` is `` `${taskId} ${title}` `` when `card.subtask` is set; `heading` is `splitQuestionTitle(dialog.title).heading`; `options` is the select's options, or `["Confirm"]` for a confirmation; `close` is `dismiss` for a select and `cancel` for a confirmation. Cuts: heading 500 characters; subtask and each option 200 characters. Options are kept in order while the card's JSON is at most 16384 bytes (`CARD_MAX_BYTES`).
- `questionContent(item: SessionTranscriptQuestion): { heading: string; subtask?: string; sections: { label: string; markdown: string }[] }`: heading as above from `item.question.title`; subtask as above from `item.subtask`; sections are `item.question.tabs` (label, markdown) when it is a confirmation with tabs; else one section with label `""` and the text `[context, message].filter(Boolean).join("\n\n")` (message only for a confirmation), or no section when that is empty. This matches TASK-417's `QuestionContent`.
- `openQuestionIds(state, ref): ReadonlySet<string>`: `questionRequestIds(threadCards(state, ref).map((card) => card.dialog))`.

### 2. The card sent to the phone

`projectCards(state, ref)` in `phone-projection.ts` returns `[phoneCard(card)]` for the first card of `threadCards(state, ref)` whose dialog `isQuestionDialog`, or `[]`. Input and editor prompts are never projected. The protocol carries a list so that a change can say "unchanged" (field absent), "closed" (empty list) or "this card", without a double option.

### 3. Question records in the phone transcript

`projectTranscript(transcript, status, openIds)` also keeps items of kind `question`:

- request id in `openIds`: entry with no outcome (open);
- else with an outcome: entry with `outcome = questionOutcomeLabel(item.outcome)`;
- else (no outcome, not open): left out, as TASK-417 decision 1 does.

The entry's `kind` is `question`, its `text` is the heading (through `trimEntryText`), `streaming` is false, and `question` holds `id`, `subtask`, `outcome` and the section labels, each cut to 200 characters. The projected transcript also keeps, for each listed question entry, its `questionContent` sections, so the view can answer `section_request` from the last projection (`PhoneTranscript.questions: ReadonlyMap<string, readonly { label; markdown }[]>`).

`PhoneView.refresh` passes `openQuestionIds(state, open)`. `diffProjection` compares `cards` with `sameJson` and puts them in the change when they differ; `sameEntry` also compares the `question` field, so an outcome change resends the entry.

### 4. Section pages

`sectionMessage(projection, thread, question, section, offset)` in `phone-projection.ts` returns `undefined` unless `thread` is the open thread, `question` is a listed record, `section` is one of its sections, and `offset` is at most the text's UTF-8 byte length and is not inside a character. Otherwise it returns `section_page` with `total` = the byte length and `text` = the longest run of whole characters from `offset` whose message is at most 65519 bytes (start from the rest of the text and shrink to a character boundary until it fits). Offsets and `total` count UTF-8 bytes. A record's content never changes for its request id, so pages of one section always join.

`PhoneView.receive` answers `section_request` like `page_request`: from `lastProjection`, at once, with no push numbering.

### 5. Protocol (no version bump)

In `crates/pi-remote-protocol/src/envelope.rs`:

```rust
pub enum EntryKind { User, Assistant, Tool, Question }

pub struct QuestionEntry {
    pub id: String,                       // the request id
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtask: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub outcome: Option<String>,          // none while open
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sections: Vec<String>,            // labels; "" for an unnamed section
}
// TranscriptEntry gets:
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub question: Option<QuestionEntry>,

#[serde(rename_all = "snake_case")]
pub enum CardClose { Dismiss, Cancel }

pub struct Card {
    pub id: String,                       // the request id
    pub thread: String,                   // the owner thread; answers go to it
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtask: Option<String>,
    pub heading: String,
    pub options: Vec<String>,
    pub close: CardClose,
}
// StateSnapshot gets:  #[serde(default, skip_serializing_if = "Vec::is_empty")] pub cards: Vec<Card>,
// StateChange gets:    #[serde(default, skip_serializing_if = "Option::is_none")] pub cards: Option<Vec<Card>>,

// ThreadAction gets:
    Answer { card: String,
             #[serde(default, skip_serializing_if = "Option::is_none")] option: Option<u32>,
             #[serde(default, skip_serializing_if = "Option::is_none")] text: Option<String> },
    Dismiss { card: String },

pub struct SectionPage { pub thread: String, pub question: String, pub section: u32,
                         pub offset: u32, pub total: u32, pub text: String }
// Message gets:
    SectionRequest { thread: String, question: String, section: u32, offset: u32 },
    SectionPage(SectionPage),
```

No protocol version bump. Nothing is released: the desktop, the core and the app ship from the same commit, and TestFlight comes after TASK-360.26. New fields are optional, so old messages read the same (the generated-types test checks this). An old peer would close the session on a new variant, as the protocol says for any undecodable frame. Version compatibility across releases is TASK-360.13. The README's `### Projection` section names the two new messages and the two new actions.

### 6. Answer and dismiss commands

`expectPhoneCommand` in `request-validation.ts` also accepts `answer` (`card` a non-empty string; `option` absent or a whole number from 0; `text` absent or a string; at least an option or a text that is not blank after trimming) and `dismiss` (`card` a non-empty string). Answer text is not checked for `/` or `!`, as a window card answer is not.

`PhoneCommandHost` gets `answerCard(ref: SessionRef, answer: PhoneCardAnswer): Promise<CardAnswerResult>` with `PhoneCardAnswer = { requestId: string; option?: number; text?: string } | { requestId: string; dismiss: true }` and `CardAnswerResult = { ok: true } | { ok: false; error: string }`. `handlePhoneCommand` checks the thread as today (found, not archived), then returns a promise of the `command_result`. `PhoneView.receive` sends it when it resolves, unless the view was disposed. `main.ts` wires `answerCard` to `store.answerCardFromPhone`.

### 7. First answer wins: card claims

New file `apps/desktop/electron/conversation/card-claims.ts`:

```ts
type CardClaim = { readonly by: "desktop" | "phone"; readonly outcome: QuestionRecordOutcome; done: boolean };
class CardClaims {
  take(key: string, claim: Omit<CardClaim, "done">): CardClaim | undefined; // undefined = taken now; else the claim that holds or decided the card
  release(key: string): void;   // the answer left the card open
  finish(key: string): void;    // the card closed; keep the claim, at most 100 finished claims (oldest dropped)
  decided(key: string): CardClaim | undefined; // the claim that holds or decided the card, if any
}
function lostMessage(claim: CardClaim | undefined): string;
```

The key is `` `${sessionKey(ref)}:${requestId}` ``. The claim's outcome uses the record's rule: a picked option is `{ type: "picked", option }` ("Confirm" for a confirmation, "Cancel" for Cancel); Dismiss and a typed reply alone are `{ type: "closed" }`. `lostMessage` gives "Answered on the desktop: SQLite", "Answered on the phone: SQLite", "Closed on the desktop without an answer.", "Closed on the phone without an answer.", or "This card is already closed." for no claim.

`ConversationOwnerHost` gets `readonly cardClaims: CardClaims` (one instance on `AppStore`) and `applyHostUiResponse(ref, response)`, which is today's body of `AppStore.respondToHostUiRequest` renamed. Every internal call in `app-store-composer.ts` that used `store.respondToHostUiRequest` calls `applyHostUiResponse`.

In `app-store-composer.ts`:

- The body of today's `answerQuestionCard` becomes `answerCardAs(store, ref, answer, attachmentsFrom, by): Promise<{ state: DesktopAppState } | { lost: CardClaim | undefined }>`. After `await store.initialize()` and the dialog lookup, it returns `{ lost: claim }` when the card is gone or its key is claimed, before anything is delivered. Otherwise it takes the claim and runs today's steps inside `try`; in `finally` it calls `finish` when `store.pendingDialog(ref, requestId)` is gone, else `release`.
- `answerQuestionCard(store, ref, answer, attachmentsFrom)` (the window) calls `answerCardAs(..., "desktop")`. On `lost` it does what a closed card does today: with text or attachments it throws `CARD_CLOSED_ERROR`; otherwise it returns `store.refreshState({ clearLastError: true })`.
- New `closeCardAs(store, ref, response, by): Promise<{ state } | { lost }>` for Dismiss and Cancel: the same lookup and claim, with the outcome `{ type: "picked", option: "Cancel" }` for `confirmed: false` and `{ type: "closed" }` for `cancelled`, then `applyHostUiResponse`, then `finish` or `release`. `closeQuestionCard(store, ref, response)` (the window) calls it with "desktop" and on `lost` returns `store.refreshState({ clearLastError: true })`.
- New `answerCardFromPhone(store, ref, answer): Promise<CardAnswerResult>`. For an answer it reads the open question dialog: none gives `{ ok: false, error: lostMessage(claims.decided(key)) }`; an option index outside the options gives "Unknown option."; else it maps the index to the label ("Confirm" for index 0 of a confirmation) and calls `answerCardAs(..., undefined, "phone")`. For dismiss it calls `closeCardAs` with `cancelled: true` (select) or `confirmed: false` (confirmation), by "phone". `lost` gives `{ ok: false, error: lostMessage(lost) }`. Otherwise it returns `{ ok: true }` when the card is gone, else `{ ok: false, error }` with the thread's session error or "The answer did not reach the thread." A thrown error gives `{ ok: false, error: message }`. It takes no attachments. `CardClaims` gets `decided(key): CardClaim | undefined` for the lookup.

`AppStore.respondToHostUiRequest(ref, response)` (the IPC entry) calls `conversationOwner.closeQuestionCard(ref, response)` when the request is an open question dialog, and `applyHostUiResponse` otherwise (text prompts). `AppStore.answerCardFromPhone` forwards to the owner.

The window UI does not change. A losing window answer looks like an answer to a closed card does today.

How the phone learns the answer that won rests only on what the desktop sends, in two ways:

- The losing command's `command_result` has `ok` false and the `lostMessage` that names the winner and where it was given.
- The card leaves `cards`, and the question entry gets the record's outcome. With the claim, only the winner's response reaches the runtime, so the record's outcome is the winner's.

"The first answer wins and a later one changes nothing" checks the first at the composer level, "A card answer from the phone takes the window's path" checks the "already closed" message through the command handler, and "A card opens, its sections page in full and it closes, in numbered changes" and the end-to-end scenario check the projected outcome. Drawing the winner on the phone screen is TASK-360.26.

### 8. The phone core keeps building, and ignores the new messages

The core uses the protocol crate, so the new variants and fields reach it. Until TASK-360.26 it changes only so that it builds and its tests pass:

- `entries_view` in `mirror.rs` and `items` in `items.rs` skip entries of kind `question`. The mirror still keeps them, so indexes and paging are unchanged.
- `Model::act` in `app.rs` treats `Answer` and `Dismiss` as not allowed. The core never builds them.
- The demo host answers `answer` and `dismiss` with `ok` false and "Not supported in the demo.", and its `StateSnapshot`, `StateChange` and `TranscriptEntry` literals get the new fields empty.

The core ignores `cards`, `section_page` and `section_request`, as it ignores any message it does not use. Every existing test of `crates/pi-remote-core`, `node scripts/check-remote-core-portable.mjs` and the iOS demo tests must still pass.

## Review bar

The scenario checks prove:

- The projection: which card a thread sends, for choices, confirmations, approvals with tabs, workflow and lead threads, prompts and two open questions; the record entries with their open state, outcome, subtask and sections; the size cuts.
- Section paging with a real 149 KB approval: every message fits, pages join to the exact markdown, wrong requests get no answer; and the card's open and close in numbered changes with `needs_you`.
- Phone answers and dismisses make the same driver calls as the same window actions, and invalid ones make none.
- The first-answer rule at the composer level with held driver calls: phone and window, two phone answers, idle and running threads, a refused write, and a card closed by Stop; and the error that names the winner.
- End to end through a local relay with the real runtime and the Rust test phone: an approval read in full and answered with text, with `needs_you` following.
- The protocol: the generated types match, and old messages round-trip unchanged.

They leave out:

- Anything the phone screen shows: TASK-360.26.
- The phone core's stopgap of decision 8 (skipping question entries, refusing card actions in the demo): only the existing core and iOS tests run it.
- The routing of the window's Dismiss IPC to `closeQuestionCard`: no race test sends a window Dismiss through IPC. The existing window Dismiss tests run that path.
- A race end to end through the relay: the race is checked at the composer level only.
- The workflow thread's mirrored records end to end: the projection test feeds a mirrored record; writing it is TASK-417's, and its tests cover it.
- Races with closes that are not answers: Stop, archive, timeouts, the extension's abort, and a free composer message that closes open questions.

These are accepted risks.

## Known limits

- If the winning answer later fails (for example its text write is refused), the card stays open and can be answered again, but a phone answer that lost to it meanwhile was already told "Answered on ...". The phone then sees the card again on the next push.
- A select with so many long options that the card's JSON passes 16 KB shows only the options that fit. The phone can still reply with text. No current card comes close.
- Until TASK-417's mirror writes the record, the desktop sends a lead's question in a workflow thread only as a card.
- Until TASK-360.26, the phone app shows no card and no question entry. A thread with a card still shows the needs-you mark.

## Left out

- Text and editor prompts on the phone: out of scope by the user's decision.
- Outline folding, two panes and word-level change rows on the phone: the user's decision; the desktop sends each section as markdown.
- A general split-and-join layer for large messages: the user's decision; only sections page.
- Attachments with a phone answer: the phone sends no files today.
- The "Sent from phone" mark on text typed with a phone answer: not asked for; the answer goes through the window's path, which has no mark.
- Sidebar quick answers' "wait for the outcome" on the phone: the phone answers like the thread's card, not like the sidebar.
- Push notifications for cards: TASK-360.12.
- The phone core, the demo host's card and the iOS screens: TASK-360.26, by the user's split.
- A test hook that holds phone commands for an iOS race test: only TASK-360.26's end-to-end test needs it.

## Size

The user chose to split the work. This change is the desktop and protocol half. TASK-360.26 "Phone core and iOS app show and answer pi-gui cards" takes the phone half (the core, the demo host and the iOS app). It waits on this change, and TASK-360.10 waits on it.

This change has 7 new or changed scenarios. The specs hold 10, because the modified transcript requirement needs its 3 unchanged scenarios copied.

Estimate: about 1050 lines of product code, 1100 lines of tests and 250 generated lines.

| Part | Product | Tests |
| --- | --- | --- |
| Protocol crate (envelope, README, generated) | 150 + 250 generated | 40 |
| Desktop (reader, projection, view, commands, validation, claims, composer, store, main) | 650 | 1050 (4 unit specs, 1 e2e spec) |
| Phone core stopgap (decision 8) | 30 | 0 |

## Review fix round 1

Review of PR #171 at `19401cd4`: 6 BLOCKING findings, all checked against the code and reproduced with the reviewer's `/tmp/pi-gui-pr171-review.1WHorp/cards.cjs`. All are accepted. The fix plan is in tasks.md, `## Review fix round 1`.

1. **Stale window Cancel (accepted, rule 1).** `applyHostUiResponse` removes the dialog before the runtime replies. During that gap `AppStore.respondToHostUiRequest` found no question dialog and sent the window's Cancel to the runtime, past the claim. The routing moves into the owner: `closeQuestionCard` is the window's only entry. It passes an open text prompt through and sends nothing for a gone card. The race test now reaches the code that routes. This replaces the review bar's "routing of the window's Dismiss IPC" gap.
2. **Rejected runtime response (accepted, rule 1).** The phone got `ok` true, and the claim kept a winner that never acted. The host now has a throwing `sendHostUiResponse`. The composer notes a rejection, gives the claim back and returns the error to the phone. The window keeps today's behaviour: the card is gone locally and the error shows.
3. **Board Approve recorded as "closed" (accepted, rule 1).** The claim's outcome now comes from the response itself: a value or `confirmed` is a pick.
4. **Oversized `command_result` (accepted, rule 1).** Every `command_result` error is cut to 1000 characters.
5. **Section from the thread just left (accepted, rule 1).** `subscribe` forgets the last projection. Page and section requests are then answered only from the new thread's projection.
6. **Round-trip not in the scenario's check (accepted, rule 3).** The protocol scenario's `Verified by` now also runs `messages_serialized_before_cards_read_and_write_unchanged`.

Contract changes in this round:
- user-questions, "The first answer to a card wins": the requirement names the board's Approve. "An answer that leaves the card open" becomes "an answer that does not reach the thread". The scenario gains four steps: the stale Cancel, the board Approve, the runtime rejection and a text prompt passing through `closeQuestionCard`.
- desktop-remote-api: "A card opens, its sections page in full and it closes, in numbered changes" gains the stale section step. "A card answer from the phone takes the window's path" gains the 66000-byte option step.
- remote-protocol: "The committed generated types match the Rust types" has a second command in its `Verified by`.

How the phone learns the winner is unchanged: the losing `command_result` and the projected outcome. A refused answer is not a winner, so it gives no "Answered on ..." message.
