## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once. Read `design.md`. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Link check and stuck attempts (Decisions 1 and 11)

- [x] 1.1 In `crates/pi-remote-core/tests/connection.rs`, write `a_dead_link_is_found_in_two_seconds_and_a_live_one_stays`, without its steer, send and queue steps. See it fail.
- [x] 1.2 Implement Decision 1 and the "Checking" banner. Update run (b) of the network switch and background tests in `tests/reconnect.rs`, the foreground step in `tests/versions.rs`, and the banner table test in `tests/screen.rs`.
- [x] 1.3 In `tests/connection.rs`, write `a_stuck_attempt_ends_after_ten_seconds_or_at_a_network_change`. Let the test shell in `tests/common/mod.rs` keep the request of a replaced socket, so the test can send its late events, and let its `suspend` deliver an event before the overdue timers. Use only events that exist today, so the test compiles without the fix. Run it before the fix and see it fail because the socket is not closed at 10000 ms. Put the command and the failure output in the pull request description.
- [x] 1.4 Implement Decision 11 and pass the test. Each connect now also asks for a 10000 ms timer, so correct the tests that count or read timers. Do not change what they prove.

## 2. Waiting messages (Decisions 2 to 5 and 7)

- [x] 2.1 In a new `crates/pi-remote-core/tests/waiting.rs`, write `messages_sent_while_reconnecting_go_out_in_order_once_each`. See it fail.
- [x] 2.2 Add the waiting list to `outgoing.rs`, the rows and `CancelWaiting` to the view and events, and sending for any thread. Allow send while stale. Update the tests of the modified scenarios, and rename the one in `tests/mirror.rs` to `unreachable_desktop_keeps_a_stale_view_that_allows_only_send`.
- [x] 2.3 Write and pass `an_unanswered_message_goes_out_again_with_its_id`.
- [x] 2.4 Write and pass `a_waiting_message_is_kept_with_its_reason_when_the_thread_cannot_take_it`.
- [x] 2.5 Add the steer, send and queue steps to the test of 1.1 and pass it.
- [x] 2.6 In `tests/uploads.rs`, write and pass `a_message_with_attachments_waits_and_uploads_again_after_a_loss`.

## 3. Saving and the banner line (Decisions 6 and 9)

- [x] 3.1 In `tests/waiting.rs`, write `waiting_messages_survive_a_restart_and_end_with_the_pairing` and `a_failed_or_slow_store_of_waiting_messages_loses_nothing`. Give the test shell in `tests/common/mod.rs` its own waiting store, with failed and held answers. See them fail.
- [x] 3.2 Add the `WaitingStore` effect with its own flags, and pass both. Do not change `StoreOperation`, `write_store` or `Prefs`. Add the new types to `tests/typegen.rs`.
- [x] 3.3 Add the waiting message lines to the banner test in `tests/screen.rs` and pass it.

## 4. App (Decisions 6 to 8)

- [x] 4.1 Regenerate the Swift bindings. Update `ComposerBar.swift` and `ThreadScreen.swift`.
- [x] 4.2 In `PairingTests.swift`, write `testWaitingMessagesLeaveThePairingUnchanged`. Add the debug launch value `PI_TEST_WAITING_MESSAGES` to `PiApp.swift`, next to `PI_TEST_LEGACY_PAIRING`, and `PI_TEST_WAITING_GROUP`, and the debug labels `test-pairing-entry`, `test-waiting-entry` and `test-waiting-store` to `RootView.swift`. Let the test end by forgetting the pairing, as its neighbours do.
- [x] 4.3 Add `WaitingKeychain.swift` and its case in `CoreShell.perform`, and pass the test. In `Keychain.swift` add only the debug read for the label. Run all of `PairingTests` and `SettingsTests`.
- [x] 4.4 In `Sockets.swift`, add only the send function of Decision 8 to `init`, and add the file to the `PiUITests` sources in `project.yml`. In a new `SocketsTests.swift`, write `testAFailedSendReportsOneClose` with a local `NWListener` WebSocket server. See it fail because no close is reported. Then report the failed send, and pass it. Put the failure output in the pull request description.
- [x] 4.5 Extend `testPairsFollowsAndReconnects` in `DesktopE2ETests.swift` and the test in `apps/desktop/tests/production/ios-app.spec.ts` as the scenario says, and run it. Look at a screenshot of the waiting rows in light and dark.

## 5. Finish

- [x] 5.1 In `docs/remote-architecture.md`, correct the line that calls the offline view read-only.
- [x] 5.2 Run every scenario of this change, all tests of `pi-client-core`, `pi-client-wasm` and `pi-remote-core`, and `node scripts/check-client-core-owner.mjs`.

## 6. Review fix round 1 (see `design.md`)

- [x] 6.1 Write the test steps for fixes 1 to 6 and 9, and `tests/attachment_memory.rs` for 8. Run them before the fixes, see each one fail for the reason in `design.md`, and put the output in the pull request description. Return the refusal test in `tests/uploads.rs` to the newest version, except for the interruption.
- [x] 6.2 Implement the fixes and pass the tests. Finding 7 needs no change.
- [x] 6.3 Update the value in `testWaitingMessagesLeaveThePairingUnchanged` and pass it.
- [x] 6.4 Run every scenario of this change again, and all tests of `pi-client-core`, `pi-client-wasm` and `pi-remote-core`.

## 7. Review fix round 2 (see `design.md`)

- [x] 7.1 Write the two test steps of round 2. Run them before the fixes and see each fail for the reason in `design.md`. Put the output in the pull request description.
- [x] 7.2 Implement both fixes and pass the tests.
- [x] 7.3 Run every Rust scenario of this change again, and all tests of `pi-client-core`, `pi-client-wasm` and `pi-remote-core`.
