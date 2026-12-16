# Tasks

Write each test first and see it fail before the code that makes it pass. Every test name below is the one in its scenario's `Verified by` line. Decisions are in design.md, numbered. The phone core's screens, the demo card and the iOS app are TASK-360.26, not this change.

## 0. Base

- [x] 0.1 Merge TASK-417's branch `origin/pi/can-we-simplify-th-e1e72c` into this branch (no rebase). Once TASK-417 is merged into `jk`, merge `jk` instead. Check that `SessionTranscriptQuestion` has `subtask` and the confirm `QuestionRecordQuestion` has `tabs` (design.md, "Dependency on TASK-417").

## 1. Protocol

- [x] 1.1 In `crates/pi-remote-protocol/tests/generated.rs`, extend `generated_types_match_the_rust_envelope`: the new type names, and three JSON strings of a `TranscriptEntry`, a `StateSnapshot` and a `StateChange` as this crate serializes them at `58d8c66e`, which must deserialize and serialize back unchanged. See it fail.
- [x] 1.2 Add the types and variants of decision 5 to `src/envelope.rs`, regenerate the committed TypeScript and Swift, and see 1.1 pass. Name `section_request`, `section_page`, `answer` and `dismiss` in the README's `### Projection` section and run the `readme` test.
- [x] 1.3 Make the phone core build again with the stopgap of decision 8 (`mirror.rs`, `items.rs`, `app.rs`, `demo.rs`). Run every test of `crates/pi-remote-core`, `node scripts/check-remote-core-portable.mjs`, the Rust lints, and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests`, and see them pass.

## 2. Desktop: reader, projection and section pages

- [x] 2.1 In `apps/desktop/tests/unit/phone-projection.spec.ts`, add "the open thread's card and question records are projected as the window draws them" and extend "every message fits the plaintext limit" as their scenarios say. See them fail.
- [x] 2.2 Add `apps/desktop/electron/remote/phone-questions.ts` (decision 1). Add `projectCards` and the question entries of `projectTranscript` with the cuts and the card budget in `phone-projection.ts` (decisions 2 and 3). See 2.1 pass, and see "a thread's transcript is projected, streams and pages newest first" still pass.
- [x] 2.3 In `apps/desktop/tests/unit/phone-view.spec.ts`, add "a card opens, its sections page in full and it closes, in numbered changes". Build the record's tabs with `designTabs` from `plugins/lifecycle/src/ask` on `openspec/changes/archive/2026-12-09-pi-runtime-process`. See it fail.
- [x] 2.4 Add `sectionMessage` (decision 4), the `section_request` case and the `cards` and `question` diffs in `phone-view.ts` (decision 3). See 2.3 pass, and run the whole of `phone-view.spec.ts`.

## 3. Desktop: first answer wins

- [x] 3.1 Add `apps/desktop/tests/unit/card-answer-race.spec.ts` with "the first answer wins and a later one changes nothing". Use a fake host like `deliveryHost` in `composer-submit-recovery.spec.ts`, with a real `CardClaims`, held driver calls, and a `pendingDialog` that follows the responses. See it fail.
- [x] 3.2 Add `apps/desktop/electron/conversation/card-claims.ts` and change `app-store-composer.ts` and `AppStore` as decision 7 says (`answerCardAs`, `closeCardAs`, `closeQuestionCard`, `answerCardFromPhone`, `applyHostUiResponse`, the IPC entry's routing). Update the fake hosts of `composer-submit-recovery.spec.ts` and any other unit spec that builds a `ConversationOwnerHost` for the rename. See 3.1 pass, and run `composer-submit-recovery.spec.ts` in full.

## 4. Desktop: commands

- [x] 4.1 In `apps/desktop/tests/unit/phone-commands.spec.ts`, add "a card answer from the phone takes the window's path". The phone side wires `handlePhoneCommand` to `createConversationOwner(host).answerCardFromPhone`; the window side calls the owner's `answerQuestionCard` and `closeQuestionCard` on a second, equal fake host. See it fail.
- [x] 4.2 Extend `expectPhoneCommand`, `PhoneCommandHost` and `handlePhoneCommand`, send the result when it resolves in `PhoneView.receive`, and wire `answerCard` in `main.ts` (decision 6). See 4.1 pass, and see "phone commands are checked and an invalid one changes nothing" still pass.

## 5. Desktop: end to end

- [x] 5.1 Add `apps/desktop/tests/core/phone-cards.spec.ts` with "a phone reads an approval in full and answers it, and the needs-you mark follows". Use a project extension with a scripted provider and a tool that asks the confirmation with tabs read from a JSON file the test writes with `designTabs`, as `question-card-toggle.spec.ts` does, and the phone helpers of `remote-api.spec.ts`. Run it and see it pass; if it passes before 2 to 4 are done, the test is wrong.
- [x] 5.2 Run `remote-api.spec.ts` in full and see it pass.

## 6. Checks

- [x] 6.1 Run `openspec validate phone-cards --strict` and `pnpm check`, and see them pass.
- [x] 6.2 Run every scenario's `Verified by` command in this change and see each pass. Also run `question-card-toggle.spec.ts`, `sidebar-quick-answers.spec.ts` and `remote-api.spec.ts` in full.

## Review fix round 1

Findings from the review of PR #171 at `19401cd4`. The reviewer's repro is `/tmp/pi-gui-pr171-review.1WHorp/cards.cjs <case>` (run from the worktree root). All six were checked and reproduced; all six are accepted. Commit the spec edits of this round (`specs/user-questions`, `specs/desktop-remote-api`, `specs/remote-protocol`) with the first fix. Write each test change first and see it fail.

- [ ] R1.1 (finding 1, rule 1: a window Cancel reached the runtime after a phone answer had claimed the card; repro `stale-dismiss`) and (finding 3, rule 1: the board's Approve was claimed as "closed without an answer"; repro `board-approve`).
  - Test first, in `apps/desktop/tests/unit/card-answer-race.spec.ts`, test "the first answer wins and a later one changes nothing": add the four new WHEN/THEN steps of its scenario (stale Cancel, board Approve, runtime rejection, text prompt). The window side calls `owner.closeQuestionCard(ref, response)`. The text prompt is a dialog `{ kind: "input", requestId: "prompt", title: "Name?" }` in the fake's `dialogs`. The rejection step needs R1.2's fake change. Before the fix, the board Approve step fails ("Closed on the desktop without an answer.") and the text prompt step fails (no response recorded).
  - In `apps/desktop/electron/conversation/app-store-composer.ts`, add `function responseOutcome(response: HostUiResponse): QuestionRecordOutcome`: `"value" in response` gives `{ type: "picked", option: response.value }`; `"confirmed" in response` gives `{ type: "picked", option: response.confirmed ? "Confirm" : "Cancel" }`; otherwise `{ type: "closed" }`. `closeCardAs` takes its claim with `outcome: responseOutcome(response)`.
  - `closeQuestionCard(store, sessionRef, response)` becomes the window's entry for every host UI response: `const dialog = store.pendingDialog(sessionRef, response.requestId); if (dialog && !isQuestionDialog(dialog)) return respondToCard(store, sessionRef, response, {});` (R1.2). Otherwise it runs as today (`closeCardAs(..., "desktop")`, and on `lost` returns `store.refreshState({ clearLastError: true })`). A gone dialog sends nothing to the runtime.
  - In `apps/desktop/electron/application/app-store.ts`, `respondToHostUiRequest(sessionRef, response)` becomes one line: `return this.conversationOwner.closeQuestionCard(sessionRef, response);`. Remove its dialog lookup.
- [ ] R1.2 (finding 2, rule 1: a runtime rejection was reported to the phone as `ok` true, and the claim kept it as the winner; repro `refused-response`).
  - In `ConversationOwnerHost`, replace `applyHostUiResponse(sessionRef, response): Promise<DesktopAppState>` with `sendHostUiResponse(sessionRef: SessionRef, response: HostUiResponse): Promise<void>`: it removes the open dialog, clears its timeout, awaits the runtime, and rejects when the runtime rejects.
  - In `AppStore`, add `async sendHostUiResponse(sessionRef, response): Promise<void>` with the body `this.removePendingExtensionDialog(sessionRef, response.requestId); this.clearExtensionDialogTimeout(sessionRef, response.requestId); await this.driver.respondToHostUiRequest(sessionRef, response);`. Wire it into the owner host in place of `applyHostUiResponse`. Delete `AppStore.applyHostUiResponse`; after R1.1 nothing else calls it.
  - In `app-store-composer.ts`, add `interface CardAttempt { refused?: string }` and `async function respondToCard(store, sessionRef, response, attempt: CardAttempt): Promise<DesktopAppState>`: `try { await store.sendHostUiResponse(sessionRef, response); } catch (error) { attempt.refused = error instanceof Error ? error.message : String(error); return store.withError(error); } return store.refreshState({ clearLastError: true });`. The window gets the same state as before.
  - In `answerCardAs` and `closeCardAs`, create `const attempt: CardAttempt = {}` right after the claim is taken, and replace every `store.applyHostUiResponse(sessionRef, X)` with `respondToCard(store, sessionRef, X, attempt)`. In their `finally`, call `store.cardClaims.release(key)` when `attempt.refused !== undefined`, else `settleClaim(...)` as today. Return `{ state }`, plus `refused: attempt.refused` when it is set. Change `CardOutcome` to `{ readonly state: DesktopAppState; readonly refused?: string } | { readonly lost: CardClaim | undefined }`.
  - In `answerCardFromPhone`, right after the `lost` check, add: `if (outcome.refused !== undefined) return { ok: false, error: outcome.refused };`.
  - Test fakes: in `card-answer-race.spec.ts`, `composer-submit-recovery.spec.ts` and `phone-commands.spec.ts`, rename the fake's `applyHostUiResponse` to `sendHostUiResponse` and make it return `undefined`. In the race fake, add `holds.refuse?: string`: when set, the fake records the call, deletes the dialog, and throws `new Error(holds.refuse)`. The runtime rejection step sets it to "runtime rejected the response".
- [ ] R1.3 (finding 4, rule 1: a losing answer's `command_result` was 66095 bytes, over the 65519-byte limit; repro `oversize-result`).
  - Test first, in `apps/desktop/tests/unit/phone-commands.spec.ts`, test "a card answer from the phone takes the window's path": add the 66000-byte option step of its scenario (a select with the one option `"x".repeat(66000)`; check `messageBytes` of the result).
  - In `apps/desktop/electron/remote/phone-commands.ts`, add `export const ERROR_MAX_CHARS = 1000;` and make `result(id, error)` send `error: cutChars(error, ERROR_MAX_CHARS)` (`cutChars` from `./phone-questions`). This bounds every `command_result`, not only lost answers.
- [ ] R1.4 (finding 5, rule 1: a `section_request` for the thread just left got its text before the new thread's snapshot; repro `stale-section`).
  - Test first, in `apps/desktop/tests/unit/phone-view.spec.ts`, test "a card opens, its sections page in full and it closes, in numbered changes": add the new AND step of its scenario (subscribe to another thread whose `getThreadTranscript` never resolves, then `section_request` for T's record; nothing is sent).
  - In `apps/desktop/electron/remote/phone-view.ts`, in the `subscribe` case of `receive`, set `this.lastProjection = undefined;` before `this.scheduler.reset()`. Section and page requests then get answers only from a projection built after the latest subscribe.
- [ ] R1.5 (finding 6, rule 3: the protocol scenario's check did not run its round-trip assertion; the reviewer's mutation in `/tmp/pi-gui-pr171-review.1WHorp/protocol-mutation` passed `generated_types_match_the_rust_envelope` and failed `messages_serialized_before_cards_read_and_write_unchanged`).
  - No code change. The scenario's `Verified by` now runs both tests. Run it and see it pass.
- [ ] R1.6 Run every scenario's `Verified by` in this change, `node /tmp/pi-gui-pr171-review.1WHorp/cards.cjs` (all cases PASS, with the reviewer's `applyHostUiResponse` hook in the script's `hybrid` read as `sendHostUiResponse`; if the script cannot be adapted, the unit tests above are the check), `composer-submit-recovery.spec.ts` in full, `question-card-toggle.spec.ts`, `sidebar-quick-answers.spec.ts`, `epic-workflow.spec.ts` (the board's Approve) and `pnpm check`.

Refuted: none.
