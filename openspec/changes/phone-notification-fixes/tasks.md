## 1. Tap without a crash

- [x] 1.1 In `apps/ios/scripts/ios.mjs`, add `--runtime <version>` to `test`, the `simulator [--runtime <version>]` subcommand that prints the UDID, the `pi-ios-test@<version> <repoRoot>` simulator name and the matching `prune-simulators` pattern (design Decision 9). Verify: `node apps/ios/scripts/ios.mjs simulator --runtime 26.3` prints a UDID of a booted iOS 26.3 simulator, and `node apps/ios/scripts/ios.mjs simulator --runtime 1.0` exits non-zero with `No iOS 1.0 simulator runtime is installed.`
- [x] 1.2 Write `DesktopE2ETests.testNotificationTapOpensItsThread` and the Playwright test `a notification tap opens its thread from the background and from a cold launch` in `apps/desktop/tests/production/ios-app.spec.ts` (design Decision 10). Verify it fails on the current code with a crash of the app after the tap.
- [x] 1.3 Replace the async `didReceive` in `apps/ios/Pi/Shell/PushNotifications.swift` with the completion-handler form of design Decision 1. Verify: the scenario "A tap opens its thread from the background and from a cold launch" passes. Commit this change's `openspec/` folder with it, and push.

## 2. Seal a notice (protocol)

- [x] 2.1 Add `crates/pi-remote-protocol/src/notice.rs` with `Notice`, `NOTICE_TITLE_CHARS`, `NOTICE_BODY_CHARS`, `seal_notice` and `open_notice`, re-export them, and add `hkdf = "0.13"` and `chacha20poly1305 = "0.11"` to the crate (design Decision 3).
- [x] 2.2 Write `a_sealed_notice_matches_the_phone_fixture` in `crates/pi-remote-core/tests/push.rs` and create `apps/ios/PiUITests/Fixtures/sealed-notice.json` from the JSON it prints on the first run (design Decision 3). Verify: `node scripts/check-cargo-test.mjs pi-remote-core push a_sealed_notice_matches_the_phone_fixture` passes. Commit and push.

## 3. The bridge sends the sealed notice

- [x] 3.1 Give `BridgeInput::Push` the fields `title` and `body`, seal in the bridge (design Decision 4), and regenerate `crates/pi-remote-node/generated/pi-remote-node.ts`.
- [x] 3.2 Update `a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it` in `crates/pi-remote-node/tests/bridge.rs` to the modified scenario. Verify: `node scripts/check-cargo-test.mjs pi-remote-node bridge a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it` and `pnpm check:rust` pass. Commit and push.

## 4. The desktop passes title and body

- [x] 4.1 Add `PhonePush` and pass `{ thread, title, body }` in `thread-notifier.ts`, and take it in `phonePushSink` and `RemoteBridgeOwner.pushToPhone` (design Decision 4).
- [x] 4.2 Update both scenarios' tests in `apps/desktop/tests/unit/thread-notifier.spec.ts`. Verify: both `Verified by` commands of spec `desktop-notifications` pass, and `pnpm typecheck` passes. Commit and push.

## 5. The relay forwards `sealed`

- [x] 5.1 Add `validSealed` and the `sealed` body to `apps/relay/src/push.ts`, read and validate `sealed` in `apps/relay/src/worker.ts`, and document the field in the protocol section of `apps/relay/README.md` (design Decision 5).
- [x] 5.2 Update the test `a desktop push reaches apns as a signed request with generic text and nothing is stored or logged` in `apps/relay/test/push.test.mjs` to the modified scenario. Verify: its `Verified by` command and the other tests of `push.test.mjs` pass. Commit and push.

## 6. The notification extension

- [x] 6.1 Add the `PiNotifications` target, `NotificationService.swift`, `NoticeOpener.swift`, `PiNotifications.entitlements`, the `keychain-access-groups` entries, the `PiKeychainGroup` Info.plist keys, and the `Keychain` group and move (design Decisions 6 and 7). Add `PiNotifications/NoticeOpener.swift` to the `PiUITests` sources in `apps/ios/project.yml`. Make the Swift warning check and `lint` in `ios.mjs` cover `PiNotifications/`.
- [x] 6.2 Update `signing` in `ios.mjs` to the modified scenario. Verify: `node apps/ios/scripts/ios.mjs signing` passes, and fails when `PiNotifications.entitlements` lacks the group.
- [x] 6.3 Write `PiUITests/NoticeOpenerTests.swift` with `testSealedNoticeShowsTitleAndReason` and `testUnopenableNoticeKeepsTheGenericText`; the test reads the fixture with `Bundle(for:)`, and builds "another phone key" by replacing `phone_key` in the fixture's pairing JSON with a fresh `Curve25519.KeyAgreement.PrivateKey()`. Verify: both `Verified by` commands pass, `node apps/ios/scripts/ios.mjs build` passes, and `pnpm check:ios` finds nothing. Commit and push.
- [x] 6.4 Add the debug seams `PI_TEST_LEGACY_PAIRING` and `test-pairing-group` (`Keychain.saveLegacy`, `Keychain.storedGroup`, `PiApp.init`, `RootView.seams`) and write `PairingTests.testOlderPairingMovesToTheSharedGroup` (design Decision 7, "Checking the move"). Verify: `node apps/ios/scripts/ios.mjs test --only PiUITests/PairingTests/testOlderPairingMovesToTheSharedGroup` passes, and fails when the move in `Keychain.load` is commented out. Commit and push.

## 7. The New thread field

- [x] 7.1 Write `testNewThreadFieldStaysAboveTheKeyboard` in `PiUITests/DemoTests+NewThread.swift` (design Decision 8). Verify it fails on the current code.
- [x] 7.2 Add the `ScrollViewReader` to `apps/ios/Pi/Views/NewThreadSheet.swift` (design Decision 8). Verify: `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadFieldStaysAboveTheKeyboard` passes, and so does the existing `testNewThreadSheetAndProjectIcons`. Commit and push.

## 8. Docs and checks

- [x] 8.1 Update `apps/ios/README.md`: the `--runtime` option, the `simulator` command, the extension, the shared keychain group, and why notification tests run on iOS 26.3. Verify: `pnpm check:ios`, `pnpm check:rust` and `node apps/ios/scripts/ios.mjs test` (all UI tests except the desktop ones) pass. Commit and push.

## 9. Rollout (approved by the user on 2026-12-22)

- [x] 9.1 Redeploy the hosted relay as in the earlier relay redeploys: build the bundle with `pnpm relay:deploy --dry-run --outdir <tmp>`, upload `worker.js` through the Cloudflare MCP tools with the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`, run `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --push`, and add a dated entry to `## Deployed run` in `apps/relay/README.md` with the bundle's SHA-256 and the smoke output. Verify: `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live smoke run of the current bundle in production mode"` passes. Commit and push.
- [x] 9.2 Run `pnpm ios:testflight` on the pushed branch. If Xcode Cloud fails to sign `me.kirsteins.pi.notifications`, register that bundle id with `POST /v1/bundleIds` (platform `IOS`, name `Pi Notifications`) through the App Store Connect API, the way `ascRequest` in `apps/ios/scripts/ios.mjs` calls it, and run `pnpm ios:testflight` again. Verify: `node apps/ios/scripts/ios.mjs testflight-status` passes.
