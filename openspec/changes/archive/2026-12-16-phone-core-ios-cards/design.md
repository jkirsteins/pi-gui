# Design

## Context

See proposal.md for why. This is the phone half of TASK-360.9. The desktop and protocol half is merged on `jk` (archived change `2026-12-16-phone-cards`). What the code does today, on `jk` at `fb3777a3`:

- **Protocol** (`crates/pi-remote-protocol/src/envelope.rs`): `Card { id, thread, subtask?, heading, options, close: dismiss|cancel }`. `StateSnapshot.cards: Vec<Card>` and `StateChange.cards: Option<Vec<Card>>` (absent = unchanged, empty = closed). `EntryKind::Question` with `TranscriptEntry.question: Option<QuestionEntry { id, subtask?, outcome?, sections: Vec<String> }>`; the entry text is the heading; an empty label is the unnamed section. `Message::SectionRequest { thread, question, section, offset }` and `Message::SectionPage(SectionPage { thread, question, section, offset, total, text })`; offsets and `total` count UTF-8 bytes. `ThreadAction::Answer { card, option?, text? }` and `ThreadAction::Dismiss { card }`.
- **Desktop**: the card's `thread` is the owner thread (a lead thread in a workflow), and answers go to it (`handlePhoneCommand` in `apps/desktop/electron/remote/phone-commands.ts` looks the thread up by key among all threads). A losing answer gets `command_result` with `ok` false and one of "Answered on the desktop: X", "Answered on the phone: X", "Closed on the desktop without an answer.", "Closed on the phone without an answer.", "This card is already closed." (`lostMessage` in `apps/desktop/electron/conversation/card-claims.ts`). A typed reply alone has the record outcome "Not answered" (`questionOutcomeLabel`). The section text of a record is served from the last projection (`sectionMessage`).
- **Phone core stopgaps** (to replace): `Mirror::entries_view` (`mirror.rs`) and `items` (`items.rs`) skip question entries; `Model::act` (`app.rs`) treats `Answer` and `Dismiss` as not allowed; `DemoHost::command` (`demo.rs`) refuses them with "Not supported in the demo."; the core ignores `cards`, `section_page` and `section_request`.
- **Core commands**: `Model.commands: Vec<(id, thread)>`. A `command_result` for the open thread sets `composer_error` (ok clears it). `session_end` (`connection.rs`) sets "Not confirmed: the connection was lost." (`NOT_CONFIRMED`) when a command of the open thread waits, and clears the list.
- **iOS app**: `ThreadScreen.swift` switches over `ItemView` (`message`, `reply`, `tools`) and puts `ComposerBar` in the bottom safe area. `ComposerBar` shows Send, Steer, Queue and Stop as the core allows, and the composer error as `composer-error`. `ReplyView` draws `BlockView`s through private block views.
- **Desktop test hooks**: `main.ts` hands every phone message to `phoneView?.receive(message)` in the `received` callback. There is no hook that holds phone commands; this change adds it.
- **TASK-417's mirror** is merged (`mirrorLeadQuestions` in `app-store-workflows.ts`), so a workflow thread gets a lead's record and card with the subtask label.

## Assumptions tested

Spikes ran in a throwaway git worktree `/tmp/pcic-spike` of `fb3777a3`, outside this worktree. The machine had a load average of about 30 from other work, so the times are slow.

1. **The new view types generate Swift.** In the spike I added `ItemView::Question { index, id, heading, subtask: Option<String>, outcome: Option<String>, sections: Vec<SectionView> }`, `SectionView { label, loading: bool, blocks: Option<Vec<BlockView>> }`, `CardView { subtask, heading, options, ticked: Option<u32>, close_label, pending }`, `ThreadView.card: Option<CardView>`, and the events `TickOption { index }`, `DismissCard`, `LoadSection { question, section }`. `cargo test -p pi-remote-core --features facet_typegen --test typegen -- --exact shell_types_generate_swift` passed. The generated Swift had `case question(index: UInt32, id: String, heading: String, subtask: String?, outcome: String?, sections: [SectionView])`, `blocks: [BlockView]?`, `card: CardView?`, `ticked: UInt32?`, `case tickOption(index: UInt32)`, `case dismissCard` and `case loadSection(question: String, section: UInt32)`.
2. **The iOS test runner runs one named test, and fails when the name matches nothing.** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerSendsSteersQueuesAndStops` built the app and passed ("Executed 1 test, with 0 failures", 4 min 40 s with the build). `node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/DemoTests/testDemoApprovalIsReadAndAnswered` (not written yet) printed "xcodebuild ran no test." and exited 1.
3. **The cargo check fails when the test does not exist.** `node scripts/check-cargo-test.mjs pi-remote-core demo demo_host_simulates_a_desktop_inside_the_core` passed. `node scripts/check-cargo-test.mjs pi-remote-core cards card_and_question_records_follow_the_desktop` exited 1 (no test target `cards` yet). The script also exits 1 when the target exists but no test of that exact name ran.
4. **The Playwright filter selects the intended test, and an unmatched filter fails.** With a fresh `pnpm install --frozen-lockfile --offline` in the spike, `playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/production/ios-app.spec.ts --list -g "the simulator app pairs, follows a thread and reconnects"` listed exactly that 1 test. The same command with `-g "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark"` (not written yet) printed "Total: 0 tests" and exited 1, with and without `--list`. The real scenario command runs `pnpm build` first through `test:e2e:runner`, as the existing iOS e2e scenario does.
5. **Rendering a large section in the core is cheap.** `markdown::render` on the 84005-byte `design.md` of `openspec/changes/archive/2026-12-09-pi-runtime-process` (the largest approval tab in TASK-360.9's spikes) took 18 ms for the first render (with the grammar load) and 2 ms for the second, in a release build on the Mac. So the core renders a section once, when its whole text is held, as it does for a finished reply.
6. **The hold hook is new.** `grep -rn "holdPhoneCommands" apps/desktop` found nothing on `jk`. The phone's messages reach `PhoneView` only through the `received` callback in `main.ts`, so the hold goes there.
7. **The existing demo checks keep their meaning.** The core demo test and the iOS composer test send "Approved" and "Hi" to "Approve the dark mode design". With the card, Send answers it with text alone, and the demo then adds the user entry and a streamed reply and clears the needs-you mark, as its Send does today. Both tests keep their steps; the tasks run them.

## Decisions

### 1. Mirror: cards and section text

In `crates/pi-remote-core/src/mirror.rs`, `Mirror` gets:

```rust
pub cards: Vec<Card>,
pub sections: HashMap<(String, u32), SectionText>,   // key: (question id, section index)

pub(crate) struct SectionText {
    pub text: String,
    pub total: u32,
    pub in_flight: bool,
    pub blocks: Option<Vec<BlockView>>,   // set once text.len() == total
}
```

- `apply_snapshot` sets `cards = snapshot.cards` and keeps only the complete sections: `sections.retain(|_, s| s.blocks.is_some())`.
- `apply_change` replaces `cards` when `change.cards` is `Some`.
- `open_thread` clears `cards` and `sections`.
- `fn auto_requests(&mut self) -> Vec<(String, u32)>`: for each entry with `question` whose `outcome` is `None` and whose `sections` is not empty, when `(id, 0)` is not in `sections`, inserts `SectionText { in_flight: true, .. }` and returns `(id, 0)`.
- `fn request_section(&mut self, question: &str, section: u32) -> bool`: true (and inserts an in-flight entry) only when an entry of the open thread has that question id, `section < sections.len()`, and the key is not in `sections`.
- `fn apply_section_page(&mut self, page: SectionPage) -> Option<(String, u32, u32)>`: ignores the page unless `open == page.thread`, the key exists, it is in flight, and `page.offset as usize == text.len()`. It appends the text and sets `total`. When `text.len() < total` it returns the next request `(question, section, text.len())`. Otherwise it sets `in_flight = false` and `blocks = Some(markdown::render(&text, false))`.

### 2. View

In `view.rs`:

- `ThreadView.card: Option<CardView>` with `CardView { subtask: Option<String>, heading: String, options: Vec<String>, ticked: Option<u32>, close_label: String, pending: bool }`. The core shows the first card of `Mirror.cards`. `close_label` is "Dismiss" for `CardClose::Dismiss` and "Cancel" for `CardClose::Cancel`.
- `ItemView::Question { index, id, heading, subtask, outcome, sections: Vec<SectionView> }` and `SectionView { label: String, loading: bool, blocks: Option<Vec<BlockView>> }`. `loading` is `in_flight`. `items` in `items.rs` pushes it in entry order, so it also ends a run of tool rows.
- `entries_view` keeps skipping question entries. Only the iOS `olderRow` uses `entries`, for an id.

### 3. Events

In `effects.rs`, three shell events: `TickOption { index: u32 }`, `DismissCard`, `LoadSection { question: String, section: u32 }`.

### 4. Commands and answers

In `app.rs`:

- `Model.commands` becomes `Vec<PendingCommand>` with `struct PendingCommand { id: String, open: String, card: Option<String> }`. `open` is the open thread when the command was sent; it decides where a result shows, as `thread` does today. `card` is the card id of an answer or dismiss. `session_end` and the `command_result` handler use `open`. The `Command` message's `thread` is the card's `thread` for an answer or dismiss, and the open thread otherwise.
- `Model.ticked: Option<(String, u32)>` (card id, option). The view's `ticked` is the option when the id is the shown card's id, so a new card starts with no tick.
- A card is pending when a `PendingCommand` has `card == Some(shown card id)`.
- `allowed()`: with a card shown and the view not stale: Send true, Steer false, Queue false, Stop when the thread runs. Otherwise as today.
- `Event::Send { text }` with a card shown goes to `answer(text)`; without a card it goes to `act` as today.
- `answer(text)`: nothing when stale or the card is pending. `option` is the tick of this card; `text` is `Some(text)` when `text.trim()` is not empty. Nothing when both are `None`. Else it sends `ThreadAction::Answer { card: id, option, text }` for `card.thread`.
- `DismissCard`: the same guards, then `ThreadAction::Dismiss { card: id }` for `card.thread`.
- `TickOption { index }`: nothing when stale, no card, pending, or `index >= options.len()`. Else it sets the tick, or clears it when the same option is ticked.
- `act` and the card actions share one function that builds the id, pushes the `PendingCommand`, and transmits (with today's "Too long to send." on `FrameError::TooLarge`).
- A refused card command sets `composer_error` from the desktop's error, like any refused command. It stays after the card closes and clears on the next ok result, `OpenThread` or `CloseThread`, as today. There is no separate card notice.

### 5. Section requests

- In `handle_message`, after a `StateSnapshot`, `StateChange` or `TranscriptPage`, the core transmits a `SectionRequest { thread: open, question, section: 0, offset: 0 }` for each pair from `auto_requests`, unless the view is stale.
- `Message::SectionPage(page)` goes to `apply_section_page`, and a returned next request is transmitted.
- `Event::LoadSection { question, section }`: when not stale and `request_section` is true, transmit the request at offset 0.
- The demo answers synchronously inside `transmit`, so a section loads in one nested call chain; the demo's Design text needs 3 pages.

### 6. Demo approval card

In `demo.rs`, thread `demo-2` "Approve the dark mode design" gets entry 6: kind `Question`, text "Approve the dark mode design", `question { id: "demo-card", subtask: "TASK-15 Dark mode", outcome: None, sections: ["Proposal", "Design"] }`. The subtask label is there so the iOS demo test can check the label; the demo has no workflow thread.

- "Proposal": a short markdown text whose first paragraph is exactly "Switch the app to a dark theme when the system is dark.".
- "Design": markdown of about 3000 bytes with headings and a list, whose last paragraph is exactly "End of the design.".
- The card: `Card { id: "demo-card", thread: "demo-2", subtask: "TASK-15 Dark mode", heading: "Approve the dark mode design", options: ["Confirm"], close: Cancel }`. It is in the snapshot's `cards` when `demo-2` is the open thread and the card is open.
- `SectionRequest`: answered only for `demo-2`, `demo-card`, section 0 or 1, and an offset at most the text's byte length and on a character boundary. The page holds at most 1024 bytes, cut back to a character boundary.
- `Answer { card, option, text }`: "This card is already closed." when the card is closed or the id differs; "Unknown option." for an option other than 0. Else the outcome is "Confirm" (option 0) or "Not answered" (no option). A text that is not blank becomes a user entry and a streamed reply, and the thread runs, as Send does. `Dismiss`: outcome "Cancel". Both close the card and clear `needs_you`. The result is ok, and the change carries the summary, the transcript from entry 6, and `cards: Some(vec![])` when `demo-2` is open.

### 7. iOS app

- New `Pi/Views/QuestionView.swift`. It shows `question-subtask-<i>` (when there is a subtask), `question-heading-<i>`, and either `question-waiting-<i>` "Waiting for your answer" or `question-outcome-<i>` with the outcome. A waiting question shows its sections. An answered one shows them after a tap on its header (`question-<i>`); `ThreadScreen` keeps the unfolded indexes in `@State`, like `expanded` for tool groups. A section row is a button `section-<i>-<s>` with the label, or "Details" for an empty label. A tap sends `.loadSection(question:section:)` when the section has no blocks and is not loading. A loading section shows a `ProgressView`. Loaded blocks show below the row.
- `ReplyView`'s block list moves into an internal `BlocksView(blocks:)` that both `ReplyView` and the section use. `ReplyView` keeps its identifier `message-<i>`.
- New `Pi/Views/CardBar.swift`, above `ComposerBar` in the bottom safe area, while `thread.card` is set. It shows `card-subtask` (when there is one), `card-heading`, one button per option `card-option-<n>` with the option text and a checkmark when ticked (sends `.tickOption(index:)`), and the button `card-close` with the close label (sends `.dismissCard`). It is disabled while `pending`.
- `ComposerBar` does not change. Its Send sends `.send(text:)`, and the core decides that it answers the card.
- `ItemView.key` gets `"q\(index)"` for a question.
- Strings from the view model show with `Text(verbatim:)`, and the code follows the TASK-360.20 guardrails.

### 8. Desktop test hooks (app test mode only)

In `apps/desktop/electron/main.ts`, inside the `if (appTestMode)` block's `__PI_APP_TEST_HOOKS`: `holdPhoneCommands()`, `heldPhoneCommands(): number` and `releasePhoneCommands()`. A variable `heldPhoneMessages: Message[] | undefined` next to `phoneView`. The `received` callback becomes: when `heldPhoneMessages` is set and `message.type === "command"`, push it; otherwise `phoneView?.receive(message)`. `releasePhoneCommands` takes the list, sets the variable to `undefined`, and passes each message to `phoneView?.receive` in order. Outside app test mode nothing sets the variable, so the callback behaves as today.

`apps/desktop/tests/helpers/remote-bridge.ts` gets `holdPhoneCommands(harness)`, `heldPhoneCommands(harness)` and `releasePhoneCommands(harness)`, written like `createRemotePairing`, and the three names in its `Hooks` type.

### 9. End-to-end test

`apps/desktop/tests/production/ios-app.spec.ts`, new test "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark", timeout 900 s, skipped off macOS. It builds the app first (`ios.mjs build`), as the existing test does.

- A project extension (`writeProjectExtension`) registers a tool `ask_choice` with parameters `{ heading: string, options: string[] }`. It calls `ctx.ui.select(heading + "\nWe need one store.", options, { signal })`. The desktop splits a title at its first line break into the heading and the context (`splitQuestionTitle` in `apps/desktop/contracts/question-dialogs.ts`), and the record's unnamed section is the context. It appends the answer to `answers.jsonl` in a log folder, and returns it.
- The scripted model (`startStopWorkRig`): when the last message is a user message "start", it calls `ask_choice` with "Which database?" and ["Postgres", "SQLite"]; for "again", "Which cache?" and ["Redis", "None"]; otherwise it answers "Done.".
- The test pairs the app like the existing test (payload through `--env PI_E2E_PAYLOAD=...`, Allow in the window), and runs `PiUITests/DesktopE2ETests/testAnswersCards`.
- Order: the test sends "start" from the window after Allow. It waits for "SQLite" in the log and for a model request whose user messages include "keep it small". Then it calls `holdPhoneCommands`, sends "again" from the window, polls `heldPhoneCommands` until it is 1, ticks "None" in the window's card (`locator("[data-question-card]").getByRole("checkbox", { name: "None", exact: true })`) and clicks `getByTestId("send")`, as `apps/desktop/tests/core/question-card-toggle.spec.ts` does, waits for "None" in the log, and calls `releasePhoneCommands`. At the end it checks that the log holds exactly "SQLite" and "None" and that the XCUITest run exited 0.
- `testAnswersCards` in `PiUITests/DesktopE2ETests.swift`: pairs, waits for the row "Alpha" to show "Needs you", opens it, waits for `card-heading` "Which database?", checks "Postgres", "SQLite", `card-close` "Dismiss" and the text "We need one store.", taps "SQLite", types "keep it small", taps Send, and waits for a `question-outcome-*` "SQLite". Then it waits for `card-heading` "Which cache?", taps "Redis" and Send, waits for `composer-error` "Answered on the desktop: None" and a `question-outcome-*` "None", goes back to the list and waits until the row "Alpha" no longer shows "Needs you". The app sees "Which cache?" only after the test held the commands, so no back channel is needed.

## Review bar

The scenario checks prove:

- The core's card and record mirror: which card shows and its fields, record items with outcome, subtask and sections, the change rules for `cards`, and the forgetting rules for section text.
- Section paging in the core: a 70000-byte section with a multi-byte character joins from two pages, pages that were not asked for change nothing, one request per section, and the blocks render.
- Answers in the core: option alone, text alone, both, dismiss, the owner thread, ticks, pending, a new card's state, Steer and Queue off, the refused answer's message, and the stale rules.
- The demo card: sections load, and the three answers give their outcomes and clear the mark.
- The iOS app in the demo: the card bar and record show the right texts, taps reach the core, a record folds and unfolds, and the list's mark goes.
- End to end with a real desktop and relay: an option with text reaches the tool and the model, a lost race shows the desktop's message and changes nothing, and the mark goes.

They leave out (accepted risks):

- How the card bar, the record and long sections look and scroll, and the pending look of the card bar.
- A section over 64 KB end to end into the app. The core test covers paging with a fake desktop, and TASK-360.9's end-to-end test covers the desktop's pages with a 149 KB approval.
- A workflow thread's subtask label end to end. The core test and the demo cover the label; TASK-360.9 and TASK-417 cover the desktop side.
- Dismiss and Cancel end to end with a real desktop, and a lost race of a dismiss: the core test and the demo cover them.
- Two phone answers to one card, and races with Stop or archive: the desktop's claims (TASK-360.9) cover them.
- Stale card behaviour in the iOS app: the core test covers it.
- The test hooks have no test of their own; only the end-to-end test runs them.

## Known limits

- If the winning answer later fails (its text write is refused), the desktop opens the card again. A phone that lost was already told "Answered on ...". It sees the card again on the next push.
- A select whose card JSON passes 16 KB keeps only its first options. The phone can still reply with text.
- The composer error is the only place for a refused answer. It stays until the next ok command or a thread change, also while a new card shows.
- A section load that the desktop never answers shows a spinner until the next snapshot.

## Left out

- Text and editor prompts on the phone: the user's decision.
- Outline folding and word-level change rows: the user's decision; sections show as markdown.
- Attachments with an answer: the phone sends no files.
- A "Sent from phone" mark: not asked for.
- A separate card notice field: the composer error already shows a refused command and stays after the card closes.
- A page-count check in the demo test: paging rules are checked in the core test; the demo serves 1024-byte pages so the app shows them.
- Any change to the desktop or the protocol beyond the test hooks: TASK-360.9 did that half.

## Size

5 scenarios: 3 in `remote-client-core` (2 new, 1 new in a modified requirement whose existing scenario is copied unchanged) and 2 in `ios-app`.

Estimate: about 900 lines of product code and 1000 lines of tests.

| Part                                                  | Product | Tests                  |
| ----------------------------------------------------- | ------- | ---------------------- |
| Core: mirror, view, events, answers, section requests | 350     | 450 (`tests/cards.rs`) |
| Core: demo card                                       | 150     | 120 (`tests/demo.rs`)  |
| iOS: QuestionView, CardBar, ThreadScreen, BlocksView  | 330     | 120 (`DemoTests`)      |
| Desktop test hooks and helpers                        | 50      | 0                      |
| End to end: Playwright test and XCUITest              | 0       | 300                    |
