# Tasks

Write each test first and see it fail before the code that makes it pass. Every test name below is the one in its scenario's `Verified by` line. Decisions are in design.md, numbered.

## 1. Core: cards, records and section pages

- [x] 1.1 Add `crates/pi-remote-core/tests/cards.rs` with `card_and_question_records_follow_the_desktop_and_sections_load_page_by_page`, using the helpers of `tests/common` (`paired_online`, `snapshot`, `change`, `FakeDesktop::read`). Build the 70000-byte "Proposal" from "# Proposal\n\n" and a repeated paragraph with one "ü" in the first page. See it fail.
- [x] 1.2 Add `SectionView`, `CardView`, `ItemView::Question` and `ThreadView.card` (decision 2), the three events (decision 3), the mirror fields and functions (decision 1), and the section requests (decision 5). Remove the question stopgap in `items.rs`. See 1.1 pass.

## 2. Core: answers

- [x] 2.1 In `tests/cards.rs`, add `the_card_answers_with_an_option_text_or_both_and_dismisses`. See it fail.
- [x] 2.2 Change `Model.commands` to `PendingCommand`, add `Model.ticked`, the card rules of `allowed()`, `answer`, `DismissCard` and `TickOption` (decision 4). Update `session_end` in `connection.rs`. Remove the `Answer`/`Dismiss` stopgap in `act`. See 2.1 pass, and run every test of `crates/pi-remote-core`.

## 3. Core: demo card

- [x] 3.1 In `tests/demo.rs`, add `demo_approval_card_is_read_and_answered`. See it fail.
- [x] 3.2 Add the demo card, its record, its sections, the section pages and the answer and dismiss handling to `demo.rs` (decision 6). Remove "Not supported in the demo.". See 3.1 pass, and see `demo_host_simulates_a_desktop_inside_the_core` still pass.
- [x] 3.3 Run `node scripts/check-remote-core-portable.mjs` and `pnpm check:rust`, and see them pass.

## 4. iOS app

- [x] 4.1 In `apps/ios/PiUITests/DemoTests.swift`, add `testDemoApprovalIsReadAndAnswered` as its scenario says. Use `reveal` to scroll to texts. See it fail.
- [x] 4.2 Add `QuestionView.swift`, `CardBar.swift` and `BlocksView`, and change `ThreadScreen.swift` (decision 7). See 4.1 pass.
- [x] 4.3 Run `node apps/ios/scripts/ios.mjs test` (all demo and pairing tests, including `testComposerSendsSteersQueuesAndStops` and `testThreadListGroupsByProject`), `pnpm check:ios` and `node apps/ios/scripts/ios.mjs guardrails`, and see them pass.

## 5. End to end

- [x] 5.1 Add the hold hooks to `apps/desktop/electron/main.ts` and the helpers to `apps/desktop/tests/helpers/remote-bridge.ts` (decision 8).
- [x] 5.2 Add `testAnswersCards` to `apps/ios/PiUITests/DesktopE2ETests.swift` and the Playwright test "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark" to `apps/desktop/tests/production/ios-app.spec.ts` (decision 9). Run it and see it pass.
- [x] 5.3 Run "the simulator app pairs, follows a thread and reconnects" in `ios-app.spec.ts` and see it still pass.

## 6. Checks

- [x] 6.1 Run `openspec validate phone-core-ios-cards --strict` and `pnpm check`, and see them pass.
- [x] 6.2 Run every scenario's `Verified by` command in this change and see each pass.

## Review fix round 1

Findings from the review of PR #172 at `abe4281e`. The reviewer's scratch logs are in `/tmp/pi-172-review.ajvyl4`. I checked all four against the code and accepted all four. No scenario text and no `Verified by` command changes: every new check is a step in an existing scenario's test. I proved each fix and each new step in a throwaway worktree of `abe4281e`. With all fixes, `cargo test --no-fail-fast -p pi-remote-core` passed and `cargo clippy -p pi-remote-core --all-targets --all-features -- -D warnings` was clean. With each fix or guard removed again, its new step failed (lines named below). Write each test step first and see it fail.

- [x] R1.1 (finding 1, rule 1: a delayed snapshot for the thread just left set B's card; the reviewer's repro failed on `abe4281e`.) The same hole exists for a delayed change: `apply_change` copies `cards` with no thread check, and a change from the old thread's stream with `base == seq` applies.
  - Test first, in `crates/pi-remote-core/tests/cards.rs`, test `card_and_question_records_follow_the_desktop_and_sections_load_page_by_page`. Replace the block under `// another thread and back forgets the text` with:
    ```rust
    open(&mut shell, &mut desktop, "x");
    shell.deliver(
        &mut desktop,
        &snapshot_with(12, entries.clone(), vec![k.clone()]),
    );
    let mut late = change(12, 11);
    late.cards = Some(vec![k.clone()]);
    shell.deliver(&mut desktop, &Message::StateChange(late));
    assert!(thread_view(&shell).card.is_none());
    assert!(thread_view(&shell).items.is_empty());
    assert!(desktop.read(&shell).is_empty());
    open(&mut shell, &mut desktop, "w");
    shell.deliver(&mut desktop, &snapshot_with(13, entries, vec![k]));
    ```
    Keep the lines after it. Before the fix, `assert!(thread_view(&shell).card.is_none())` fails: B shows `w`'s card. Each of the two code changes below is needed alone: with only one of them, this assert still fails.
  - In `crates/pi-remote-core/src/mirror.rs`, add the field `pub cards_for_open: bool` to `Mirror`, with the doc comment `/// A snapshot for the open thread arrived since it was opened, so changes may set its cards.`. `open_thread` sets it to `false`.
  - `apply_snapshot` returns `bool`. At its start: `let thread = snapshot.transcript.as_ref().map(|p| p.thread.as_str()); if thread.is_some() && thread != self.open.as_deref() { return false; }`. This ignores the whole snapshot: no field changes, and `resync_sent` stays as it is. After `self.cards = snapshot.cards;` add `self.cards_for_open = true;`. Return `true` at the end.
  - `apply_change`: replace `if let Some(cards) = change.cards {` with `if let Some(cards) = change.cards.filter(|_| self.cards_for_open) {`. Everything else in a change applies as today.
  - In `crates/pi-remote-core/src/app.rs`, `handle_message`, case `Message::StateSnapshot`: `if !self.mirror.apply_snapshot(snapshot) { return Command::done(); }`, then `self.auto_sections()` as today.
  - Do not set `resync_sent` in `open_thread`. I tried that. It breaks `composer_sends_steers_queues_and_stops` in `tests/mirror.rs`, whose fake desktop sends changes after `OpenThread` without a snapshot. A change after an ignored snapshot has a `base` that does not match, so the core resyncs as for any gap.
  - The reviewer's file `review_card_race.rs` is not added. On a phone with no earlier thread list, the ignored snapshot leaves no thread to open, so its `expect("B stays open")` panics. The step above starts from a phone that has the thread list.
  - Known limit. A snapshot without a transcript is accepted. The desktop sends one when it fails to read the subscribed thread's transcript. If the thread just left failed that way and its snapshot arrives late, its cards still show until the open thread's snapshot comes.
- [x] R1.2 (finding 2, rule 2.) Trigger: while the shown card's answer waits for its result, the user types and taps Send. Broken invariant: the composer shows Send only when Send acts. Consequence: `answer` ignores the event, and `ComposerBar.submit` clears the field, so the typed text is lost with no error.
  - Test first, in `tests/cards.rs`, test `the_card_answers_with_an_option_text_or_both_and_dismisses`: right after `assert!(thread_view(&shell).card.unwrap().pending);`, add `assert!(!thread_view(&shell).composer.can_send);`. Before the fix it fails (line 346 in my spike).
  - In `app.rs`, add `fn shown_card_pending(&self) -> bool { self.shown_card().is_some_and(|card| self.card_pending(&card.id)) }` next to `card_pending`. In `allowed()`, the card arms become `ThreadStatus::Running => [!self.shown_card_pending(), false, false, true]` and `_ => [!self.shown_card_pending(), false, false, false]`. Stop stays on while the thread runs.
  - The iOS app needs no change: `ComposerBar` hides Send when `canSend` is false, so no tap can clear the field.
- [x] R1.3 (finding 3, rule 3: the reviewer rendered only page one's prefix, and the scenario's test still passed.)
  - In `tests/cards.rs`, test `card_and_question_records_follow_the_desktop_and_sections_load_page_by_page`, right after the `BlockView::Heading ... "Proposal"` assert, add `assert_eq!(blocks, markdown::render(&text, false));` (`markdown` comes from `use pi_remote_core::*`). With the renderer cut to the first 40000 bytes, it fails (line 196 in my spike). No product change.
- [x] R1.4 (finding 4, rule 3: with the thread guard removed from `apply_section_page`, the scenario's test still passed, because the wrong-thread page had offset 0 and the offset guard rejected it.)
  - In the same test, change the wrong-thread page (thread `"x"`, question `"q1"`, section 0) to `offset: u32::try_from(cut).unwrap()` and `total: 70_000`, keeping `text: "other"`. That is the offset the core waits for, so only the thread guard can reject it. With the guard removed, the `assert!(desktop.read(&shell).is_empty())` after the bad pages fails (line 178 in my spike). No product change.
- [x] R1.5 Run every scenario's `Verified by` command in this change, `cargo test -p pi-remote-core` in full, `node scripts/check-remote-core-portable.mjs` and `pnpm check:rust`. Run `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testDemoApprovalIsReadAndAnswered` and `--only PiUITests/DemoTests/testComposerSendsSteersQueuesAndStops`, because Send now hides while a card answer waits.

Refuted: none.
