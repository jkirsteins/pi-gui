## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, types, values and file paths. Use them as written. Do not touch `spikes/remote-foundation/`, `crates/pi-remote-protocol/` or `apps/relay/src/`.
- [x] 0.3 Every cargo command needs `~/.cargo/bin` on `PATH`. The `node scripts/check-cargo-test.mjs` checks add it themselves.

## 1. The crate and its generated types

- [x] 1.1 Create `crates/pi-remote-node` as in Decision 1 and add it to the root `Cargo.toml` members. Write `src/io.rs` exactly as in Decision 2 and a `src/lib.rs` that exports it. Run `cargo build -p pi-remote-node` so `Cargo.lock` updates.
- [x] 1.2 Write `tests/generated.rs` with the test `generated_types_match_the_rust_io` (Decision 2). Run it once with `PI_REMOTE_UPDATE_GENERATED=1` to write `generated/pi-remote-node.ts`, then without. Add the `.prettierignore` and `eslint.config.mjs` entries. Run `node scripts/check-cargo-test.mjs pi-remote-node generated generated_types_match_the_rust_io`. Commit and push.

## 2. The bridge state machine (write each test first, see it fail, then the code)

- [x] 2.1 In `tests/bridge.rs`, write a test `Env` with a settable clock and a queue of random bytes, and a helper that feeds inputs and collects outputs. Write the test `the_bridge_signs_in_and_sends_heartbeats` from the spec scenario. Verify the signature with `ed25519_dalek::VerifyingKey::verify_strict`, and compute the expected room id in the test from the seed.
- [x] 2.2 Implement `Bridge::new`, `Start`, connect, `Opened`, `Text` and the heartbeat timer of Decision 3. Run `node scripts/check-cargo-test.mjs pi-remote-node bridge the_bridge_signs_in_and_sends_heartbeats`. Commit and push.
- [x] 2.3 Write the test `the_bridge_reconnects_with_backoff_after_silence_and_on_wake` from the spec scenario. For the smallest delays queue `r = 0` for each attempt; for the largest queue an `r` with `r % (half + 1) == half` for each attempt's `half`. Check that events with the old `conn` after a wake produce no output.
- [x] 2.4 Implement `Closed`, lost, the retry timer, the silence drop and `Resume` (Decisions 3 and 4). Run the 2.3 check and the 2.1 check. Commit and push.
- [x] 2.5 Write the test `a_replayed_handshake_does_not_count_as_a_connected_phone` from the spec scenario. Build the phone side with `pi_remote_protocol::initiate` and a registry that knows the phone. Decrypt the bridge's `send_binary` with the phone's `Session`.
- [x] 2.6 Implement `Binary`, drop the session, `Send` and the `Phone` and `Received` outputs. Run the 2.5 check. Commit and push.
- [x] 2.7 Write the test `a_phone_pairs_and_later_reconnects_from_the_reported_registry` from the spec scenario. Decode the payload with `PairingPayload::decode`. Advance the test clock by 300_001 ms for the late payload.
- [x] 2.8 Implement `CreatePairing` and the `Registry` output. Run the 2.7 check and all of `cargo test -p pi-remote-node`. Commit and push.

## 3. The addon

- [x] 3.1 Write `src/node.rs` and `build.rs` as in Decisions 1 and 5.
- [x] 3.2 Write `apps/desktop/scripts/build-remote-addon.mjs` and the `build:remote-addon` script, and wire it into `build`, `preview` and `scripts/dev.mjs` (Decision 10). Run `pnpm --dir apps/desktop run build:remote-addon` and check `lipo -archs apps/desktop/out/native/pi_remote_node.node` lists `x86_64` and `arm64`. Run `pnpm check:rust`. Commit and push.

## 4. Setting, state, IPC and the Settings row

- [x] 4.1 In `apps/desktop/tests/unit/ipc-request-validation.spec.ts`, write the test `phone access accepts only a boolean` from the spec scenario. It fails first.
- [x] 4.2 Add the ui-state fields, `DesktopAppState.phoneAccess`, the IPC channel, its validation, the preload method and the store method of Decision 8. Run the scenario check `pnpm check:architecture && pnpm test:guards && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ipc-request-validation.spec.ts -g "phone access accepts only a boolean"`. Commit and push.
- [x] 4.3 Add the Settings row, the message keys in `en.ts` and `zh-CN.ts`, and the keywords (Decision 8). The row calls `setPhoneAccessEnabled` through the action helper.

## 5. The bridge process, the identity and the owner

- [x] 5.1 Write `bridge-messages.ts`, `bridge-entry.ts` and `bridge-process.ts` (Decision 6 and 9), and add the `"remote-bridge"` input to `electron.vite.config.mjs`.
- [x] 5.2 Write `remote-identity.ts` (Decision 7) and add the `use-mock-keychain` switch in test mode in `main.ts`, before `app.whenReady()`.
- [x] 5.3 Write `RemoteBridgeOwner` (Decision 9), make it in `main.ts`, wire `powerMonitor` `resume`, and add the test hooks of Decision 11.

## 6. Test tools

- [x] 6.1 Add the `port` and `persistDir` options and the returned process group id to `startRelay` in `apps/relay/test/wrangler-dev.mjs` (Decision 12). Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "frames pass between the room's desktop and phone only"` to see the relay tests still pass.
- [x] 6.2 Write `crates/pi-remote-node/examples/test_phone.rs` (Decision 12). Run `pnpm check:rust`. Commit and push.

## 7. Desktop scenarios (in `apps/desktop/tests/core/remote-bridge.spec.ts`)

Write each test from its spec scenario, run its `Verified by` command, fix until it passes, then commit and push.

- [x] 7.1 `turning phone access on and off starts and ends the bridge`. Three launches: a new profile with no ui-state; an older profile with the ui-state `{"version":19,"sidebarCollapsed":true}`; and a profile with `{"version":19,"remoteRelayUrl":"<local relay>"}`, where the switch is turned on and off. In the first two, check `remoteBridge().relayUrl` is `wss://pi-relay.kirsteins.me` and do not turn the switch on. Find the process by `serviceName` in `app.getAppMetrics()`.
- [x] 7.2 `the bridge comes back in the same room after a restart`. Get the keys from `remoteIdentity()` and check raw bytes, hex, base64 and base64url forms of both against the file bytes.
- [x] 7.3 `a Rust test phone pairs and gets an encrypted answer`. Use one random key and phone id for both runs; pass `--pair` only to the first.
- [x] 7.4 `the bridge reconnects after network loss, a relay restart and wake`. Give it a 240 s timeout. SIGSTOP and SIGCONT go to the relay's process group.
- [x] 7.5 `a killed bridge shows Stopped unexpectedly and the switch recovers it`. Kill with `process.kill(pid, "SIGKILL")`. Use the scripted model for the thread.

## 8. Packaged check

- [x] 8.1 Write `apps/desktop/tests/production/packaged-remote-bridge.spec.ts` and `apps/desktop/scripts/check-packaged-remote-bridge.mjs` (Decision 10). Run `node apps/desktop/scripts/check-packaged-remote-bridge.mjs`. Afterwards check that `lipo -info node_modules/node-pty/build/Release/pty.node` still says arm64. Commit and push.

## 9. Docs

- [x] 9.1 `docs/remote-architecture.md`: say that `crates/pi-remote-node/` exists, add rows for the bridge's cargo checks, the desktop spec and the packaged check to "How to check", and add a short "Desktop bridge" section that links to this change's design for the spike results. Run `node plugins/lifecycle/bin/check.mjs scripts/remote-architecture-doc.test.mjs "the decisions and the layout are recorded and linked"`.
- [x] 9.2 `docs/architecture.md`: the "Remote bridge" owner row (Decision 9). `apps/desktop/README.md`: Rust with both macOS targets is a prerequisite for desktop builds on macOS.

## 10. Final checks

- [x] 10.1 Run `pnpm check:rust`, `pnpm typecheck`, `pnpm lint`, `pnpm check:architecture` and `pnpm test:guards`. All must pass.
- [x] 10.2 Run every `Verified by` command of the spec once more and report each result.
