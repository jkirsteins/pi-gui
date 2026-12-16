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

## Review fix round 1

Six findings, all accepted. No scenario text and no `Verified by` command changes. Each fix comes with a regression test that fails before the fix. Commit and push after each task. Run `pnpm typecheck`, `pnpm lint`, `pnpm check:rust`, `pnpm check:architecture` and `pnpm test:guards` at the end, then every `Verified by` command of the spec.

- [x] R1.1 (finding 1, rule 1: demonstrated by the reviewer's probe `off-before-spawn.cjs`; reproduced by the designer on 2026-12-15) A bridge turned off before Electron's `spawn` event keeps running untracked. Cause: `UtilityProcess.kill()` returns `false` and does nothing before `spawn`, and the `start` message posted before `spawn` is still delivered. Fix: the launcher holds messages until `spawn` and kills a child that was stopped before it.
  - New file `apps/desktop/electron/remote/bridge-child.ts`. It must not import `electron`. Contents:
    ```ts
    import type { BridgeInbound, BridgeToMain } from "./bridge-messages";
    import type { BridgeProcess } from "./bridge-process";

    /** The part of Electron's UtilityProcess the bridge launcher uses. */
    export interface BridgeChild {
      readonly pid: number | undefined;
      postMessage(message: BridgeInbound): void;
      kill(): boolean;
      on(event: "message", listener: (output: BridgeToMain) => void): unknown;
      once(event: "spawn" | "exit", listener: () => void): unknown;
    }

    /** Before `spawn`, kill() does nothing, so messages wait for `spawn` and a stop before it kills at `spawn`. */
    export function wrapBridgeChild(child: BridgeChild): BridgeProcess;
    ```
    State inside `wrapBridgeChild`: `spawned = false`, `killed = false`, `held: BridgeInbound[] = []`. `child.once("spawn", ...)`: set `spawned = true`; if `killed`, call `child.kill()` and return; otherwise post every held message in order and empty `held`. `postMessage(m)`: do nothing if `killed`; post at once if `spawned`; otherwise push to `held`. `kill()`: set `killed = true`, empty `held`, and call `child.kill()` only if `spawned`. `pid`, `onMessage` and `onExit` pass through as today.
  - `bridge-process.ts`: `launchBridgeProcess()` returns `wrapBridgeChild(utilityProcess.fork(...))` with the same fork arguments. Remove the inline object literal.
  - Test: new file `apps/desktop/tests/unit/remote-bridge-process.spec.ts` with a fake child (a Node `EventEmitter` with `pid`, a `posted` array, a `kills` counter, `postMessage` pushing to `posted`, and `kill` incrementing `kills` and returning `false` before spawn). Two tests:
    - `a bridge stopped before spawn gets no message and is killed at spawn`: post a `start` message, call `kill()`, check `posted` is empty and `kills` is 0, emit `spawn`, then check `posted` is still empty and `kills` is 1. Before the fix, `posted` holds the `start` message, so the test fails.
    - `messages posted before spawn arrive at spawn in order`: post A and B, check `posted` is empty, emit `spawn`, check `posted` is `[A, B]`, post C, check `[A, B, C]`.
  - Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/remote-bridge-process.spec.ts`. Designer spike: the same change applied to a copy of the built launcher made the reviewer's probe print `No request while off`; the child was killed at `spawn` (`kill()` returned `true`) and emitted `exit`.

- [x] R1.2 (finding 3, rule 1: demonstrated by the reviewer's probe `main.cjs`; reproduced by the designer) Quit does not cancel a start that is waiting for the identity, and the store's subscription can start the bridge again during the quit flush. Fix: `dispose()` makes the owner terminal.
  - `remote-bridge-owner.ts`: add `private disposed = false`. `dispose()`: set `disposed = true` first, then do what it does today and also call `this.rejectPairings()`. `sync()`: return at once when `disposed`. `start()`: after `await` of the identity, change the check to `if (this.disposed || !this.options.settings().enabled) return;`.
  - To test this without Electron, inject the identity loader: add `readonly loadIdentity: (userDataDir: string) => Promise<RemoteIdentity>` to `RemoteBridgeOwnerOptions`, use it in `start()`, and change the import of `remote-identity` to `import type { RemoteIdentity }`. In `main.ts`, pass `loadIdentity: loadOrCreateRemoteIdentity`.
  - Test: new file `apps/desktop/tests/unit/remote-bridge-owner.spec.ts`. The fake `launch` returns a fake `BridgeProcess` and counts launches and kills. `loadIdentity` returns a promise the test resolves by hand. Two tests:
    - `quit during a start launches no bridge, and no later sync starts one`: settings enabled, `sync()`, `dispose()`, resolve the identity, wait for pending promises (`await new Promise((r) => setImmediate(r))`), check 0 launches; call `sync()` again, check 0 launches and `loadIdentity` called once. Before the fix there is 1 launch, so the test fails.
    - `quit kills the running bridge and later syncs start nothing`: `sync()`, resolve, wait, check 1 launch; `dispose()`, check 1 kill; `sync()`, check still 1 launch.
  - Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/remote-bridge-owner.spec.ts`. Designer spike: the `disposed` checks in a copy of the built owner made the reviewer's probe print `{"disposed":true,"dialedAfterDispose":false}`.

- [x] R1.3 (finding 2, rule 1: demonstrated by the reviewer's probe `remote-bridge-persistence.../main.cjs`) When startup stops with a diagnostic (for example a corrupt attachment file), `UiStatePersistence` is `blocked` and `flushNow()` returns without writing. The restored `phoneAccessEnabled: true` still starts the bridge, and turning it off shows Off without saving, so a restart turns phone access back on. Fix: phone access does not run and cannot change while saved settings cannot be written. This does not patch `flushNow`, which other callers rely on.
  - `app-store.ts`: add `private phoneAccessEffective(): boolean { return this.phoneAccessEnabled && this.uiStatePersistence.ready; }`. Use it in `phoneAccessSettings().enabled` and in `withPhoneAccess` (`enabled` and the `status` condition). The saved `phoneAccessEnabled` stays unchanged in the ui-state snapshot.
  - `setPhoneAccessEnabled`: after `await this.initialize()` and the platform check, if `!this.uiStatePersistence.ready`, return `this.withError("Phone access cannot change while saved settings cannot be written.")` and change nothing. Keep the rest. The equal-value early return uses `this.phoneAccessEffective() === enabled`, so a click while blocked reaches the error. Main makes the owner only after `await store.initialize()`, so readiness is settled before the owner's first `sync()`.
  - Test: in `apps/desktop/tests/core/remote-bridge.spec.ts`, add `phone access stays off while saved settings cannot be written`. Write the ui-state `{"version":19,"phoneAccessEnabled":true,"remoteRelayUrl":"ws://127.0.0.1:9"}` and the file `attachments/probe.json` with the text `{` into a new profile, then launch. Check that the switch is not checked, the status reads "Off", and `bridgeProcesses` is empty. Click the switch; it stays unchecked and no bridge process appears within 2 seconds. Read `ui-state.json`: `phoneAccessEnabled` is still `true`. Before the fix the switch is checked and a bridge process runs, so the test fails. Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "phone access stays off while saved settings cannot be written"`.

- [x] R1.4 (finding 4, rule 3: the review bar covers every backoff delay; the designer removed `self.failures = 0` from the `ready` branch in a scratch copy and the scenario test stayed green) The test does not prove that `ready` resets accumulated backoff. Scenario 2 already says the bridge "fails again and again ..., then reaches `ready` and is closed once more"; the test must follow that order.
  - `crates/pi-remote-node/tests/bridge.rs`, in `the_bridge_reconnects_with_backoff_after_silence_and_on_wake`: after the second `delays(...)` call (largest delays, 7 failures), keep that rig. Feed `Opened`, a `challenge` and `ready` on its current connection (`delays` must return the last `conn`: change it to return `(Vec<u32>, u32)` and update both callers). Queue `500u32.to_le_bytes()` and close the connection. The status is `Reconnecting` and the retry delay is exactly 1000. Without the reset, `failures` is 8 and the delay is 15500, so the test fails.
  - Check that the mutation now fails: in a scratch copy, remove `self.failures = 0;` from the `ready` branch and run `cargo test -p pi-remote-node --test bridge`.

- [x] R1.5 (finding 5, rule 3: the review bar covers the silence drop while open; the designer removed `self.silent = 0` from the `Text` branch in a scratch copy and both tests stayed green) No test proves that a relay answering `pong` keeps the socket open past three ticks.
  - `crates/pi-remote-node/tests/bridge.rs`, in `the_bridge_reconnects_with_backoff_after_silence_and_on_wake`, section "Silence after the socket opened": after `Opened`, first run four heartbeat ticks, each followed by `rig.text(conn, "pong")`. Check that each tick's output holds `SendText "ping"` and no `Close`. Then keep the existing two silent ticks and the third that closes. Without the reset, the third ponged tick closes the socket, so the test fails.
  - Check that the mutation now fails: in a scratch copy, remove `self.silent = 0;` from the `Text` branch and run `cargo test -p pi-remote-node --test bridge`.

- [x] R1.6 (finding 6, rule 2: trigger is an app that fails to launch, for example under Rosetta, which the packaged check exists to catch, or `harness.close()` rejecting; invariant is that every test stops the relay it started; consequence is a detached `wrangler dev`/workerd process group left running with a listening port after each failing run) Relays are started before the `try`, and `relay.stop()` runs after `harness.close()` in the same `finally`.
  - `apps/desktop/tests/helpers/remote-bridge.ts`: keep a module-level `const startedRelays = new Set<LocalRelay>()`. `startLocalRelay` adds each relay it starts and returns a relay whose `stop` removes it from the set before calling the real `stop`. Add `export async function stopStartedRelays(): Promise<void>`: for each relay in the set, send `SIGCONT` to `-relay.pgid` (ignore errors, since a frozen relay cannot stop), then `await relay.stop()`.
  - `apps/desktop/tests/core/remote-bridge.spec.ts` and `apps/desktop/tests/production/packaged-remote-bridge.spec.ts`: add `test.afterEach(stopStartedRelays)` at the top level. Remove every `await relay.stop()` from the `finally` blocks; keep `relay.stop({ keep: true })` in the restart step. Keep the `if (frozen) SIGCONT` line.
  - Test: in `apps/desktop/tests/core/remote-bridge.spec.ts`, add `a relay a test did not stop is stopped after the test`. Call `startLocalRelay()`, keep only its `pgid`, call `stopStartedRelays()`, then check that `process.kill(-pgid, 0)` throws with code `ESRCH`. Before the fix `stopStartedRelays` does not exist, so the test fails. Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "a relay a test did not stop is stopped after the test"`.
  - Also run `PI_APP_TEST_MODE=background PI_APP_TEST_RELEASE_DIR=release-does-not-exist PI_APP_TEST_EXPECTED_ARCH=arm64 pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/production/packaged-remote-bridge.spec.ts`. It must fail at launch. Count `pgrep -f "wrangler dev --ip 127.0.0.1" | wc -l` before and after the run; the two counts must be equal.

## Review fix round 2

One finding, accepted. No scenario text and no `Verified by` command changes. This is a test-only fix.

- [x] R2.1 (rule 5: `apps/desktop/tests/AGENTS.md`, "Flaky tests": wait on the app's real state, and do not race product calls against wall-clock deadlines) The test `phone access stays off while saved settings cannot be written` in `apps/desktop/tests/core/remote-bridge.spec.ts` sleeps 2 seconds after the click and then checks the same state it saw before the click. A click that has not settled passes too. The refusal itself is a real, observable state: `SettingsRow` renders `ActionErrorAlert` (`role="alert"`, message in `.action-error__message`) as the element right after the row.
  - In that test, replace `await new Promise((resolve) => setTimeout(resolve, 2_000));` with these waits, in this order:
    ```ts
    const message = "Phone access cannot change while saved settings cannot be written.";
    const { row } = await openPhoneAccessRow(window);
    const alert = row.locator("xpath=following-sibling::*[1]");
    await expect(alert).toHaveAttribute("role", "alert", { timeout: 5_000 });
    await expect(alert.locator(".action-error__message")).toHaveText(message);
    await expect(row).not.toHaveAttribute("aria-busy", "true");
    ```
    Take `toggle` and `row` from the same `openPhoneAccessRow(window)` call made before the click, instead of calling it twice. Keep the checks after the waits: the toggle is not checked, `expectStatus(window, "Off", 5_000)`, and `bridgeProcesses(harness)` is empty. Keep the saved `phoneAccessEnabled: true` check after `harness.close()`.
  - No timer may remain in this test.
  - Why this proves the fix: the alert appears only when `setPhoneAccessEnabled` has returned the refusal, so every later check runs on the settled state. Without the R1.3 guard, the call succeeds, no alert appears, and the wait fails after 5 seconds.
  - Designer check on 2026-12-15, against the current build with a profile like the test's (saved `phoneAccessEnabled: true` and a corrupt `attachments/probe.json`): before the click, 0 alerts held the message. After the click, the row's next sibling had `role="alert"` with exactly that message, it was the only alert with that text, the row was not busy, the toggle was not checked, and the status read "Status: Off".
  - Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "phone access stays off while saved settings cannot be written"`, then `pnpm lint` and `pnpm typecheck`. Commit and push.
