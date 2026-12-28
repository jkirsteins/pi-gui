## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once. Read `design.md` and use its names. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Driver (Decision 1)

- [x] 1.1 In `packages/pi-sdk-driver/test/message-ids.test.mts`, write `the driver reports when pi took a message` from its scenario. See it fail.
- [x] 1.2 Add `onAccepted` to the driver interface, `pi-sdk-driver.ts`, `session-supervisor.ts` and `apps/desktop/electron/runtime/runtime-driver.ts`, and the busy rule for a settling run. Run the scenario and all driver tests. No existing driver test may need a change.

## 2. Main (Decisions 2 and 3)

- [ ] 2.1 In `apps/desktop/tests/unit/message-ids.spec.ts`, write `a phone message is answered when it is taken, and a failed one says why`. Let the fake driver also hold queue writes and call `onAccepted`. See it fail.
- [ ] 2.2 Implement Decisions 2 and 3. In `phone-commands.spec.ts`, the test of "Phone commands are checked and an invalid one changes nothing" needs `await` on its three valid sends; change nothing else in it. Run the scenario and all of `message-ids.spec.ts`, `phone-commands.spec.ts`, `phone-queue.spec.ts` and `phone-start.spec.ts` in `apps/desktop/tests/unit`.
- [ ] 2.3 In `apps/desktop/tests/core/remote-api.spec.ts`, write `the app answers the phone when pi takes the message, and a crash before that fails it`. `apps/desktop/tests/core/composer-draft-flush.spec.ts` shows how to add a project extension. Put the extension in a helper that the next test can use too. Run it, then the whole file.
- [ ] 2.4 In `apps/desktop/tests/core/runtime-process.spec.ts`, write `a send cut off before pi took it gives the text back and shows the error` with the same extension helper. See it fail without the new `taken` condition of Decision 2, then pass. Run the whole file.

## 3. Shared core and window (Decision 4)

- [ ] 3.1 Write `crates/pi-client-core/tests/outgoing.rs` and the new test in `crates/pi-client-wasm/tests/client_core.rs` from their scenarios. See them fail.
- [ ] 3.2 Implement Decision 4: `outgoing.rs`, the wasm client, `contracts/client-core.ts`, `contracts/desktop-state.ts`, `submitComposer` in main, `desktop-app-state.ts` and `use-session-composer.tsx`. Run both scenarios and `node scripts/check-client-core-owner.mjs`. The hook must need no new decision.
- [ ] 3.3 Run the `Verified by` commands of "Outgoing messages are held in the core and behave as before" and "Drafts are held in the core and kept for recently viewed threads" in `openspec/specs/shared-client-core/spec.md`. They must pass with no change to what the window shows.

## 4. Phone, interim (Decision 5)

- [ ] 4.1 In `crates/pi-remote-core/tests/client_drafts.rs`, write `a_failed_messages_text_comes_back_and_newer_text_is_never_replaced`. See it fail.
- [ ] 4.2 Implement Decision 5. Run the scenario and `cargo test -p pi-remote-core`.

## 5. Finish

- [ ] 5.1 Run the `Verified by` command of "Queued messages keep their ids into the transcript and over a restart" in `openspec/specs/message-ids/spec.md` (acceptance criterion 2), every `Verified by` command of this change, and the baseline checks in `docs/ci-baseline.md`.
- [ ] 5.2 Update the version text in `crates/pi-remote-protocol/README.md` only where it says when `command_result` is sent. Review the diff for unused code. Commit and push.
