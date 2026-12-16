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
- [ ] 4.3 Run `node apps/ios/scripts/ios.mjs test` (all demo and pairing tests, including `testComposerSendsSteersQueuesAndStops` and `testThreadListGroupsByProject`), `pnpm check:ios` and `node apps/ios/scripts/ios.mjs guardrails`, and see them pass.

## 5. End to end

- [x] 5.1 Add the hold hooks to `apps/desktop/electron/main.ts` and the helpers to `apps/desktop/tests/helpers/remote-bridge.ts` (decision 8).
- [ ] 5.2 Add `testAnswersCards` to `apps/ios/PiUITests/DesktopE2ETests.swift` and the Playwright test "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark" to `apps/desktop/tests/production/ios-app.spec.ts` (decision 9). Run it and see it pass.
- [ ] 5.3 Run "the simulator app pairs, follows a thread and reconnects" in `ios-app.spec.ts` and see it still pass.

## 6. Checks

- [ ] 6.1 Run `openspec validate phone-core-ios-cards --strict` and `pnpm check`, and see them pass.
- [ ] 6.2 Run every scenario's `Verified by` command in this change and see each pass.
