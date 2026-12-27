## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Check that `SUPPORTED_VERSIONS.max` is still 15 on `jk`; if not, use the next free number (see design.md). Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. Use its names and file paths as written. Run `pnpm install` once if the worktree has no `node_modules`.
- [x] 0.3 For each scenario, write the test first and see it fail. Then make it pass with the scenario's `Verified by` command.

## 1. Driver (Decisions 2 to 4)

- [x] 1.1 Create `packages/pi-sdk-driver/test/message-ids.test.mts` on the setup of `sent-from-phone.test.mts`, with a prompt template and an extension file in the agent folder. Write the two driver scenarios of `specs/message-ids/spec.md`.
- [x] 1.2 Add `messageId?` to `SessionMessageInput` and `SessionTranscriptMessage`, and `hasUserMessage` to the driver interface in `packages/session-driver`. Wire `hasUserMessage` through `pi-sdk-driver.ts`, `SESSION_METHODS` in `process/protocol.ts` and `apps/desktop/electron/runtime/runtime-driver.ts`.
- [x] 1.3 Create `packages/pi-sdk-driver/src/compat/pi-message-id.ts` and install it where `installStepEnd` is installed.
- [x] 1.4 In `session-supervisor.ts`, use `withMessageId` for the direct prompt, `queueMessageWithPi` and the turn started from the queue. Match by id at `message_start`, set the id again at `message_end`, and remove the text match.
- [x] 1.5 Fill `messageId` in `session-supervisor-utils.ts` when the transcript is read.
- [x] 1.6 Run `sent-from-phone`, `queue-after-settle`, `thread-pause`, `thread-messages` and `archived-send-guard` in `packages/pi-sdk-driver/test`.

## 2. Shared core and window (Decision 1)

- [x] 2.1 Write the scenario of `specs/shared-client-core/spec.md` in `crates/pi-client-wasm/tests/client_core.rs`.
- [x] 2.2 Add `crates/pi-client-core/src/message_id.rs`. Add the random bytes to `send_begin` and `message_id` to `Submit` in `crates/pi-client-wasm`.
- [x] 2.3 Pass the bytes in `apps/desktop/contracts/client-core.ts`, and pass the effect's message id to `api.submitComposer` in `use-session-composer.tsx`. Add no new decision or state in TypeScript. Run `node scripts/check-client-core-owner.mjs`.

## 3. Main (Decisions 4 and 5)

- [x] 3.1 Create `apps/desktop/tests/unit/message-ids.spec.ts` on the fake conversation of `phone-queue.spec.ts`. Write the scenario "A repeated id is sent once, and a failed send frees its id".
- [x] 3.2 Accept `messageId` in the preload, `expectOptionalDeliverOptions` and `submitComposer`.
- [x] 3.3 Create `apps/desktop/electron/conversation/sent-messages.ts` and use it in `submitComposerToSession`. Mark each failure path of Decision 5.
- [x] 3.4 Use the message id for the queue entry, the driver input and the live row. Add `messageId?` to main's transcript message and set it in `app-store-timeline.ts`.

## 4. Protocol and phone (Decision 6)

- [x] 4.1 Write `crates/pi-remote-protocol/tests/message_ids.rs`. Add `MESSAGE_ID_SINCE_VERSION` and `TranscriptEntry.message_id`, and raise the maximum to 16. Generate the TypeScript and Swift types again. Update both ranges and the envelope part of the README.
- [x] 4.2 Update the tests that fix the maximum at 15: `versions.rs`, `decisions.rs` and `subthread_cards.rs` in `crates/pi-remote-protocol/tests`, and `screen.rs` in `crates/pi-remote-core/tests`.
- [x] 4.3 Change `composer_sends_steers_queues_and_stops` in `crates/pi-remote-core/tests/mirror.rs` to its new scenario. Add `Event::MessageId` and the waiting send to `crates/pi-remote-core`, and use the id in `start_send_upload`. Update other phone core tests only where a version 16 send now has a message id. Run `cargo test -p pi-remote-core`.
- [x] 4.4 Write the projection scenario in `phone-projection.spec.ts`, and send `message_id` from `phone-projection.ts`.
- [x] 4.5 Write the phone command scenario in `phone-commands.spec.ts`. Add the repeat check to `handlePhoneCommand`, its host methods in `main.ts`, and `messageId` to `submitPhoneMessage`.

## 5. End to end and wrap-up

- [x] 5.1 Write the scenario "Queued messages keep their ids into the transcript and over a restart" in `apps/desktop/tests/core/remote-api.spec.ts`.
- [x] 5.2 Run every scenario's `Verified by` command, `pnpm check`, `pnpm test:desktop-unit`, `cargo test --workspace` and `composer-responsive-actions.spec.ts`. Build the iOS app if the generated Swift changed.
