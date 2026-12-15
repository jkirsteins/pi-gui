## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the names, types, values and file paths. Use them as written. Do not change `crates/pi-remote-protocol/`, `crates/pi-remote-core/`, `apps/relay/` or `crates/pi-remote-node/src/`.
- [ ] 0.3 Run `pnpm install` in this worktree if `node_modules` is missing. Cargo commands need `~/.cargo/bin` on `PATH`; `node scripts/check-cargo-test.mjs` adds it itself.

## 1. Shared helpers and the generic scheduler (no behaviour change)

- [ ] 1.1 Move `apps/desktop/src/features/threads/stage-title.ts` and `thread-groups.ts` to `apps/desktop/contracts/` (Decision 1). Fix every import. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts apps/desktop/tests/unit/thread-groups.spec.ts`, `pnpm typecheck` and `pnpm check:architecture`.
- [ ] 1.2 Write `apps/desktop/electron/windows/push-scheduler.ts` and make `StatePushScheduler` extend it (Decision 2). Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/state-push-scheduler.spec.ts` and `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/delta-state-pushes.spec.ts`. Both must pass unchanged. Commit and push.

## 2. Payload types (write each test first, see it fail, then the code)

- [ ] 2.1 Write `scripts/remote-protocol-types.test.mjs` with the test `the desktop uses only the generated protocol types` from the spec scenario. Parse the generated file and the desktop files with `typescript` (as `scripts/check-contract-authority.mjs` does). Add it to the root `test:guards` list. It fails until task 3 creates the three phone modules.

## 3. Projection

- [ ] 3.1 In `apps/desktop/tests/unit/phone-projection.spec.ts`, write `the projection lists projects and threads with the mvp fields`. Build the state with the fixture helpers that `thread-groups.spec.ts` uses. Find each thread's row in the sidebar model, nested or not, and compare `needs_you` with `threadIndicator(row) === "waiting"`.
- [ ] 3.2 Implement `projectThreads` (Decisions 3 and 5). Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "the projection lists projects and threads with the mvp fields"`. Commit and push.
- [ ] 3.3 Write `a thread's transcript is projected, streams and pages newest first` in the same file. For the paging part, build a `PhoneView` with a fake host (see 4.1) whose open thread has 130 projected entries.
- [ ] 3.4 Implement `projectTranscript` and the page functions (Decision 4). Run the 3.3 check: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a thread's transcript is projected, streams and pages newest first"`. Commit and push.
- [ ] 3.5 Write `every message fits the plaintext limit` in the same file. Record every message the fake host's `send` gets, and check each with `Buffer.byteLength(JSON.stringify(message), "utf8") <= 65519`.
- [ ] 3.6 Implement the limits of Decision 5, including the snapshot in place of an oversize change. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "every message fits the plaintext limit"`. Commit and push.

## 4. Phone view

- [ ] 4.1 In `apps/desktop/tests/unit/phone-view.spec.ts`, write `every subscribe gets a snapshot and changes are numbered and batched` with a fake host (a settable `snapshot()`, listener lists for `subscribe` and `subscribeToExtensionUi`, a transcript map, a recording `send`) and the fake clock style of `state-push-scheduler.spec.ts`.
- [ ] 4.2 Implement `PhoneView` and `diffProjection` (Decision 6). Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "every subscribe gets a snapshot and changes are numbered and batched"`, then the three checks of task 3 again. Commit and push.

## 5. Commands

- [ ] 5.1 In `apps/desktop/tests/unit/phone-commands.spec.ts`, write `phone commands are checked and an invalid one changes nothing` with a fake `PhoneCommandHost` that records `submit` and `stop` calls and returns `undefined` from `sendBlock`.
- [ ] 5.2 Add `expectPhoneCommand` to `request-validation.ts` and write `handlePhoneCommand` (Decision 7). Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "phone commands are checked and an invalid one changes nothing"`. Now run task 2.1's check: `node --test scripts/remote-protocol-types.test.mjs && node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope`. Commit and push.

## 6. The mark in the driver

- [ ] 6.1 Write `packages/pi-sdk-driver/test/sent-from-phone.test.mts` with the test `a phone message keeps its mark after the session file is reopened`. Copy the fixture style of `custom-message-transcript.test.mts` (a real driver, a scripted `streamFunction`). Hold the second reply with a promise so the steer and the follow-up are queued while it runs. Record every `streamFunction` context and check no message holds `pi-gui.sent-from` or `"device"`.
- [ ] 6.2 Add the `sentFrom` fields and `SENT_FROM_CUSTOM_TYPE` to `packages/session-driver`, and the driver changes of Decision 8. Run `pnpm build:shared && node --test --test-name-pattern "a phone message keeps its mark after the session file is reopened" packages/pi-sdk-driver/test/sent-from-phone.test.mts` and the whole `pnpm --filter @pi-gui/pi-sdk-driver test`. Commit and push.

## 7. Main wiring

- [ ] 7.1 Add `getThreadTranscript`, `phoneSendBlock` and `submitPhoneMessage` to `DesktopAppStore`, and the `sentFrom` option of Decision 7 to `submitComposerToSession` and `sendMessageToSession`. Copy `sentFrom` onto user rows in `appendUserMessage` and `appendQueuedUserMessage`.
- [ ] 7.2 Change `RemoteBridgeOwner` and `main.ts` as in Decision 6.
- [ ] 7.3 Add the "Sent from phone" label to `timeline-item.tsx` (Decision 8).

## 8. Test phone and end-to-end tests

- [ ] 8.1 Add `--interactive` to `crates/pi-remote-node/examples/test_phone.rs` and `startInteractivePhone` to `apps/desktop/tests/helpers/remote-bridge.ts` (Decision 9). Run `cargo build -p pi-remote-node --example test_phone` and `pnpm check:rust`.
- [ ] 8.2 Run the changed bridge scenario: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "a Rust test phone pairs and gets an encrypted answer"`. Then run all of `remote-bridge.spec.ts`. Commit and push.
- [ ] 8.3 In `apps/desktop/tests/core/remote-api.spec.ts`, write `a paired phone gets the thread list and live numbered changes`. Reuse the launch, relay and pairing helpers of `remote-bridge.spec.ts`. Rename with `emitTestSessionEvent` and a `sessionUpdated` event, as `delta-state-pushes.spec.ts` does. Archive Gamma through the app before the phone subscribes. Run its check from the spec. Commit and push.
- [ ] 8.4 Write `a phone opens a thread, pages back and follows streaming without changing the window`. Seed Long with `seedLongSessionFixture` (60 pairs) before launch. Script the model with a `chunks` reply (`["part one", " part two"]`) and a `pause` promise the test resolves. Read main's view for the window through the existing test hooks. Run its check. Commit and push.
- [ ] 8.5 Write `phone commands drive a thread and invalid ones change nothing`. Queue "desk queued" by typing it in Alpha's composer and pressing Enter while Alpha runs. Add the attachment through the app's composer attachment path with a small file. Start the edit with the card's Edit button and end it with Cancel, as `queued-messages.spec.ts` does, and read `editingQueuedMessageId` with `getDesktopState(window)`. Use a `chunks` reply with `pause` for "phone start", a `hang` reply for "phone hang", and read `server.requests` for the steer and queue order. Run its check. Commit and push.
- [ ] 8.6 Write `a message from the phone is marked in the desktop transcript after a restart`. Quit with `harness.close()` and launch again with the same user data and agent folders. Run its check. Commit and push.

## 9. Docs and wrap-up

- [ ] 9.1 Add the "## Desktop remote API" section to `docs/remote-architecture.md` (Decision 10). Run `node --test scripts/remote-architecture-doc.test.mjs`.
- [ ] 9.2 Run every scenario check of this change once more, then `pnpm check:architecture`, `pnpm test:guards`, `pnpm typecheck`, `pnpm lint` and `pnpm format:check`. Review the diff for duplicate paths and leftovers (the old placeholder snapshot, old helper files). Commit and push.
