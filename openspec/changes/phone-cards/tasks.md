# Tasks

Write each test first and see it fail before the code that makes it pass. Every test name below is the one in its scenario's `Verified by` line. Decisions are in design.md, numbered. The phone core's screens, the demo card and the iOS app are TASK-360.26, not this change.

## 0. Base

- [ ] 0.1 Merge TASK-417's branch `origin/pi/can-we-simplify-th-e1e72c` into this branch (no rebase). Once TASK-417 is merged into `jk`, merge `jk` instead. Check that `SessionTranscriptQuestion` has `subtask` and the confirm `QuestionRecordQuestion` has `tabs` (design.md, "Dependency on TASK-417").

## 1. Protocol

- [ ] 1.1 In `crates/pi-remote-protocol/tests/generated.rs`, extend `generated_types_match_the_rust_envelope`: the new type names, and three JSON strings of a `TranscriptEntry`, a `StateSnapshot` and a `StateChange` as this crate serializes them at `58d8c66e`, which must deserialize and serialize back unchanged. See it fail.
- [ ] 1.2 Add the types and variants of decision 5 to `src/envelope.rs`, regenerate the committed TypeScript and Swift, and see 1.1 pass. Name `section_request`, `section_page`, `answer` and `dismiss` in the README's `### Projection` section and run the `readme` test.
- [ ] 1.3 Make the phone core build again with the stopgap of decision 8 (`mirror.rs`, `items.rs`, `app.rs`, `demo.rs`). Run every test of `crates/pi-remote-core`, `node scripts/check-remote-core-portable.mjs`, the Rust lints, and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests`, and see them pass.

## 2. Desktop: reader, projection and section pages

- [ ] 2.1 In `apps/desktop/tests/unit/phone-projection.spec.ts`, add "the open thread's card and question records are projected as the window draws them" and extend "every message fits the plaintext limit" as their scenarios say. See them fail.
- [ ] 2.2 Add `apps/desktop/electron/remote/phone-questions.ts` (decision 1). Add `projectCards` and the question entries of `projectTranscript` with the cuts and the card budget in `phone-projection.ts` (decisions 2 and 3). See 2.1 pass, and see "a thread's transcript is projected, streams and pages newest first" still pass.
- [ ] 2.3 In `apps/desktop/tests/unit/phone-view.spec.ts`, add "a card opens, its sections page in full and it closes, in numbered changes". Build the record's tabs with `designTabs` from `plugins/lifecycle/src/ask` on `openspec/changes/archive/2026-12-09-pi-runtime-process`. See it fail.
- [ ] 2.4 Add `sectionMessage` (decision 4), the `section_request` case and the `cards` and `question` diffs in `phone-view.ts` (decision 3). See 2.3 pass, and run the whole of `phone-view.spec.ts`.

## 3. Desktop: first answer wins

- [ ] 3.1 Add `apps/desktop/tests/unit/card-answer-race.spec.ts` with "the first answer wins and a later one changes nothing". Use a fake host like `deliveryHost` in `composer-submit-recovery.spec.ts`, with a real `CardClaims`, held driver calls, and a `pendingDialog` that follows the responses. See it fail.
- [ ] 3.2 Add `apps/desktop/electron/conversation/card-claims.ts` and change `app-store-composer.ts` and `AppStore` as decision 7 says (`answerCardAs`, `closeCardAs`, `closeQuestionCard`, `answerCardFromPhone`, `applyHostUiResponse`, the IPC entry's routing). Update the fake hosts of `composer-submit-recovery.spec.ts` and any other unit spec that builds a `ConversationOwnerHost` for the rename. See 3.1 pass, and run `composer-submit-recovery.spec.ts` in full.

## 4. Desktop: commands

- [ ] 4.1 In `apps/desktop/tests/unit/phone-commands.spec.ts`, add "a card answer from the phone takes the window's path". The phone side wires `handlePhoneCommand` to `createConversationOwner(host).answerCardFromPhone`; the window side calls the owner's `answerQuestionCard` and `closeQuestionCard` on a second, equal fake host. See it fail.
- [ ] 4.2 Extend `expectPhoneCommand`, `PhoneCommandHost` and `handlePhoneCommand`, send the result when it resolves in `PhoneView.receive`, and wire `answerCard` in `main.ts` (decision 6). See 4.1 pass, and see "phone commands are checked and an invalid one changes nothing" still pass.

## 5. Desktop: end to end

- [ ] 5.1 Add `apps/desktop/tests/core/phone-cards.spec.ts` with "a phone reads an approval in full and answers it, and the needs-you mark follows". Use a project extension with a scripted provider and a tool that asks the confirmation with tabs read from a JSON file the test writes with `designTabs`, as `question-card-toggle.spec.ts` does, and the phone helpers of `remote-api.spec.ts`. Run it and see it pass; if it passes before 2 to 4 are done, the test is wrong.
- [ ] 5.2 Run `remote-api.spec.ts` in full and see it pass.

## 6. Checks

- [ ] 6.1 Run `openspec validate phone-cards --strict` and `pnpm check`, and see them pass.
- [ ] 6.2 Run every scenario's `Verified by` command in this change and see each pass. Also run `question-card-toggle.spec.ts`, `sidebar-quick-answers.spec.ts` and `remote-api.spec.ts` in full.
