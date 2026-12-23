## Context

See proposal.md - Why. The push path today (change `2026-12-21-phone-push-notifications`):

- `ThreadNotifier` (`apps/desktop/electron/platform/thread-notifier.ts`) picks a `ThreadNotification` `{ target, title, body }` and calls `pushToPhone(sessionKey(pick.target))`. The title is the thread title, the body is the reason (error message, question text, notice text).
- `RemoteBridgeOwner.pushToPhone(thread)` posts `{type:"input",input:{type:"push",content:{thread}}}` to the Rust bridge (`crates/pi-remote-node/src/bridge.rs`), which sends the relay `{"type":"push","token":...,"thread":...}`.
- The relay (`apps/relay/src/push.ts`, `worker.ts`) posts a fixed body to APNs: title `pi-gui`, body `A thread needs your attention.`, plus `thread`.
- The phone's `AppDelegate` (`apps/ios/Pi/Shell/PushNotifications.swift`) maps a tap to `Event::NotificationOpened`, and the core opens the thread.
- Pairing keys: the phone stores its static X25519 private key (`phone_key`) and the desktop's static public key (`desktop_key`) in its keychain item (JSON from `crates/pi-remote-core/src/credentials.rs`). The bridge holds the desktop's static private key (`noise`) and each phone record's public key (`PhoneRecord.key`). So both sides can already derive a shared key with no new pairing step.

## Goals / Non-Goals

**Goals:** the confirmed understanding: no crash on a tap, the tap opens its thread, the notification shows the thread title and the reason, sealed end to end, generic text when it does not open, and the New thread field stays above the keyboard.

**Non-Goals:**

- When notifications are sent, the pairing flow, and the relay privacy rule (all unchanged).
- Showing a notification while the app is in the foreground (`willPresent` stays unimplemented).
- Notification grouping, badges, images or actions.
- The keyboard fix in landscape or with other text sizes than the checked one (the fix is general, but only one case is checked).

## Decisions

### 1. The crash: use the completion-handler delegate method

**Proven cause (spikes 1 and 2).** `AppDelegate` implements `userNotificationCenter(_:didReceive:) async` as `nonisolated`. Swift exposes it to Objective-C through a compiler-made thunk that runs the async body and then calls the system's completion handler. Because the method is `nonisolated`, the thunk runs on the Swift cooperative pool, so it calls the completion handler on a background thread. UIKit's completion handler (`-[UIApplication _updateSnapshotAndStateRestorationWithAction:windowScene:]`, via `_performBlockAfterCATransactionCommitSynchronizes:`) asserts it runs on the main thread, throws `NSInternalInconsistencyException`, and the app aborts (`SIGABRT`). The real app, tapped from a `simctl push` banner on the iOS 26.3 simulator, crashed with this stack (report `Pi-2026-12-22-090108.ips`, faulting queue `com.apple.root.user-initiated-qos.cooperative`):

```
objc_exception_throw
-[NSAssertionHandler handleFailureInMethod:object:file:lineNumber:description:]
-[UIApplication _performBlockAfterCATransactionCommitSynchronizes:]
-[UIApplication _updateStateRestorationArchiveForBackgroundEvent:saveState:exitIfCouldNotRestoreState:updateSnapshot:windowScene:]
-[UIApplication _updateSnapshotAndStateRestorationWithAction:windowScene:]
@objc closure #1 in AppDelegate.userNotificationCenter(_:didReceive:)
thunk for @escaping @callee_guaranteed @Sendable @async () -> ()
```

The Rust core is not involved: the abort happens in the thunk after the delegate body ran.

**Fix.** Replace the async method with the completion-handler form, still `nonisolated`. It reads the `thread` string, hands it to the main actor with `Task { @MainActor in ... buffer.send(event) }`, and calls `completionHandler()` before it returns, on the thread iOS called it on (the main thread):

```swift
nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
) {
    if let thread = response.notification.request.content.userInfo["thread"] as? String {
        Task { @MainActor in
            if let event = PushRouting.tapEvent(userInfo: ["thread": thread]) { self.buffer.send(event) }
        }
    }
    completionHandler()
}
```

Add one short comment on why the async form must not come back. This exact code builds under the repository's Swift 6 settings with warnings as errors, and the real app no longer crashes on the same tap (spike 2).

### 2. The notice key: static-static X25519 and HKDF

Both sides derive `key = HKDF-SHA256(salt = empty, ikm = X25519(own static private, peer static public), info = "pi-gui-notice-v1", 32 bytes)`.

- No pairing change and no new stored secret: both keys exist since pairing.
- The key is bound to this desktop and this phone. Another paired phone or a revoked phone cannot open it.
- Alternatives rejected: a new random secret sent in the Noise session (needs a protocol message, storage on both sides and a migration for existing pairings); the user rejected plaintext through the relay and a phone-side title cache.
- One key for all notices of a pair is fine with a random 96-bit nonce per notice (far below 2^32 notices).

### 3. The wire format (spec `remote-protocol`)

`sealed = base64url_nopad(nonce(12) || ChaCha20-Poly1305(key, nonce, aad = thread id as UTF-8, plaintext = JSON {"title","body"}))`. The thread id as associated data stops the relay or anyone else from moving a sealed notice to another thread. Rust's `chacha20poly1305` combined output (ciphertext then tag) equals CryptoKit's `ChaChaPoly.SealedBox(combined:)` layout after the nonce (spike 3).

Size: the title is cut to 80 characters and the body to 240 (keep 77 or 237, add `...`). Worst case, every character JSON-escaped to 6 bytes: 80*6 + 240*6 + 22 + 12 + 16 = 1970 bytes, so `sealed` is at most 2627 characters. The relay accepts up to 3000. The APNs body is then at most about 120 bytes of constants + 800 bytes of thread id (200 characters, 4 bytes each) + 3000 + 20 < 4096 bytes, the APNs limit.

New module `crates/pi-remote-protocol/src/notice.rs`, re-exported from `lib.rs`:

```rust
/// A notification's title and body.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Notice { pub title: String, pub body: String }
/// Characters kept of a title.
pub const NOTICE_TITLE_CHARS: usize = 80;
/// Characters kept of a body.
pub const NOTICE_BODY_CHARS: usize = 240;
/// Seals `notice`, cut to the limits, for `phone` and `thread`.
pub fn seal_notice(desktop: &StaticKeypair, phone: &PublicKey, thread: &str, notice: &Notice, nonce: [u8; 12]) -> String;
/// Opens a sealed notice for `thread`, or None.
pub fn open_notice(phone: &StaticKeypair, desktop: &PublicKey, thread: &str, sealed: &str) -> Option<Notice>;
```

X25519 is `MontgomeryPoint(peer.0).mul_clamped(own.private_bytes())` from `curve25519-dalek` (already a dependency). `hkdf = "0.13"` and `chacha20poly1305 = "0.11"` become direct dependencies of `pi-remote-protocol`; both are already in `Cargo.lock` (0.13.0 and 0.11.0), so no new crate is downloaded. `open_notice` is the reference the Rust tests use; the phone opens in Swift.

**The shared fixture.** `apps/ios/PiUITests/Fixtures/sealed-notice.json` = `{"pairing": <standard base64 of the phone's stored pairing bytes>, "thread": "w1:s1", "sealed": <S>, "title": "Fix login", "body": "Approve the design?"}`. The Rust test `a_sealed_notice_matches_the_phone_fixture` (`crates/pi-remote-core/tests/push.rs`) builds the same object: it pairs with `paired_online(&mut FakeDesktop::new())` (deterministic keys and randomness), takes `shell.store` as the pairing bytes and `desktop.device` as the phone key, seals with nonce `[1; 12]`, and compares with the parsed file. On a mismatch it prints the expected JSON, which the implementer writes to the file once. It then opens with the phone keypair from the stored `phone_key`, checks `w2:s2` and `StaticKeypair::from_private([3; 32])` give `None`, and seals a title of 100 `é` and a body of 300 `a` to check the cut (`é` proves the cut counts characters, not bytes). The Swift tests read the same file, so the two languages are pinned to one format.

### 4. The bridge seals; the desktop passes title and body

- `BridgeInput::Push { thread: String, title: String, body: String }` (each with a doc comment). The generated `crates/pi-remote-node/generated/pi-remote-node.ts` is regenerated.
- On `Push`, when `self.authed` and the confirmed phone has a `push_token`: take 12 bytes from `env.random`, decode the record's `key` with the existing `device_key`, call `seal_notice(&self.noise, &key, &thread, &Notice { title, body }, nonce)`, and `send_control` `{"type":"push","token":token,"thread":thread,"sealed":sealed}`.
- `thread-notifier.ts` exports `interface PhonePush { readonly thread: string; readonly title: string; readonly body: string }`. `pushToPhone` takes a `PhonePush`, and `start()` calls `pushToPhone({ thread: sessionKey(pick.target), title: pick.title, body: pick.body })`.
- `remote-bridge-owner.ts` imports the type. `phonePushSink` returns `(push) => owner()?.pushToPhone(push)`, and `pushToPhone(push)` posts `{ type: "input", input: { type: "push", content: { thread, title, body } } }`.

The desktop already sends the same title and body to its own notification, so the phone shows what the desktop shows.

### 5. The relay forwards `sealed`

- `push.ts` exports `validSealed(sealed: unknown): sealed is string`, true for `/^[A-Za-z0-9_-]{1,3000}$/`.
- `sendPush(settings, token, thread, sealed?: string)`. Without `sealed` the body is unchanged. With it: `{"aps":{"alert":{"title":PUSH_TITLE,"body":PUSH_BODY},"sound":"default","mutable-content":1},"thread":thread,"sealed":sealed}`, in this key order.
- `worker.ts` reads `sealed` from the control message and passes it to `push`. The push is invalid (`400 invalid`, no APNs) when `sealed` is present and `validSealed` fails. The rate-limit order stays: validate, then spend.
- `sealed` lives only in local variables, like the token and the thread id. The README's protocol section documents the field.
- An old desktop sends no `sealed`, and its pushes keep the old body. An old phone app has no extension, so it shows the generic alert. Both directions keep working.

### 6. The Notification Service Extension

New target `PiNotifications` (`type: app-extension`, iOS 18.0, bundle id `me.kirsteins.pi.notifications`, team `FN5YR78T7X`, automatic signing, `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` equal to the app's). The `Pi` target depends on it, which embeds it. Sources: `apps/ios/PiNotifications/NotificationService.swift`, `apps/ios/PiNotifications/NoticeOpener.swift`, and `apps/ios/Pi/Shell/Keychain.swift`. Its Info.plist has `NSExtension` (`NSExtensionPointIdentifier` `com.apple.usernotifications.service`, `NSExtensionPrincipalClass` `$(PRODUCT_MODULE_NAME).NotificationService`), `CFBundleDisplayName` `Pi Notifications` and `PiKeychainGroup`.

`NoticeOpener.swift` imports only `Foundation`, `CryptoKit` and `UserNotifications`, so `PiUITests` also compiles it (added to its sources, like `PushRouting.swift`):

```swift
/// Opens a push's sealed notice with the stored pairing.
enum NoticeOpener {
    /// A copy of `content` with the notice's title and body, or `content` itself when the notice does not open.
    static func content(for content: UNNotificationContent, pairing: Data?) -> UNNotificationContent
}
```

It reads `thread` and `sealed` strings from `userInfo`, decodes the pairing JSON's `phone_key` and `desktop_key` (unpadded base64url, 32 bytes each), derives the key with `Curve25519.KeyAgreement` and `hkdfDerivedSymmetricKey(using: SHA256.self, salt: Data(), sharedInfo: Data("pi-gui-notice-v1".utf8), outputByteCount: 32)`, opens `ChaChaPoly.SealedBox(combined:)` (the decoded bytes) with the thread as authenticated data, and decodes `{"title","body"}`. Any failure returns `content` unchanged. On success it returns a `mutableCopy` with only `title` and `body` replaced, so `userInfo` and the `thread` stay.

`NotificationService: UNNotificationServiceExtension` overrides only `didReceive(_:withContentHandler:)`: `contentHandler(NoticeOpener.content(for: request.content, pairing: Keychain.load().map { Data($0) }))`. It answers at once, so `serviceExtensionTimeWillExpire` keeps the default.

### 7. The shared keychain group

- `Pi.entitlements`, `PiRelease.entitlements` and the new `PiNotifications/PiNotifications.entitlements` get `keychain-access-groups` = `[$(AppIdentifierPrefix)me.kirsteins.pi.shared]`. No App ID capability is needed for a team-prefixed keychain group.
- The `Pi` and `PiNotifications` Info.plists get `PiKeychainGroup: $(AppIdentifierPrefix)me.kirsteins.pi.shared`, so code and entitlements expand the same prefix.
- `Keychain` reads the group once from `Bundle.main` (`PiKeychainGroup`). `save` deletes, then adds with `kSecAttrAccessGroup` set to the group and the same accessibility (`AfterFirstUnlockThisDeviceOnly`, which the extension can read while the phone is locked after the first unlock). `load` queries without a group (so it finds an item in any of the app's groups), also asks for `kSecReturnAttributes`, and when the item's `kSecAttrAccessGroup` is not the shared group, calls `save` with the same bytes. That moves a pairing saved by an older build into the shared group on the next launch. `delete` stays.

**Checking the move.** The UI test runner cannot use the keychain at all (spike 9), so the check runs in the app through two debug-only seams, like the existing `PI_TEST_SEAMS` button:

- `Keychain` gets, under `#if DEBUG`, `static func saveLegacy(_ value: [UInt8])` (delete, then add with `kSecAttrAccessGroup` set to the shared group without its `.shared` suffix, which is the app's own application-identifier group where older builds saved) and `static func storedGroup() -> String?` (the `kSecAttrAccessGroup` of the stored pairing, or nil).
- `PiApp.init`, under `#if DEBUG`, decodes `PI_TEST_LEGACY_PAIRING` (standard base64) when it is set and calls `Keychain.saveLegacy` before the core is created.
- `RootView.seams`, under `#if DEBUG` and `PI_TEST_SEAMS=1`, also shows a `TimelineView(.periodic(from: .now, by: 1))` with a `Text(verbatim:)` of `Keychain.storedGroup() ?? "none"`, identifier `test-pairing-group`, font `Theme.Font.badge`.

`PairingTests.testOlderPairingMovesToTheSharedGroup` reads the fixture's `pairing` with `Bundle(for:)`, launches with `PI_TEST_SEAMS=1` and `PI_TEST_LEGACY_PAIRING`, waits up to 20 seconds for `test-pairing-group`'s label to end with `me.kirsteins.pi.shared`, and then checks that `banner-title` is not "Not paired" and `app.textFields["Pairing code"]` does not exist. The fixture's relay (`wss://relay.test/`) is unreachable, so the app stays on the thread list while it retries. On the current code the label does not exist, so the test fails; without the move in `load` the label ends with `me.kirsteins.pi` and the test fails.

### 8. The New thread field

Wrap the `ScrollView` of `NewThreadSheet` in a `ScrollViewReader`, give the field `.id("new-thread-field")`, and add `.onChange(of: text) { proxy.scrollTo("new-thread-field", anchor: .bottom) }` on the `ScrollView`. Spike 7 shows this keeps the whole field above the keyboard. `.defaultScrollAnchor(.bottom, for: .sizeChanges)` was tried first and changed nothing.

The test `testNewThreadFieldStaysAboveTheKeyboard` (in `PiUITests/DemoTests+NewThread.swift`) launches with the arguments `-UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityL`, taps "Try demo", opens New thread, taps the field, waits for the keyboard, types `line N\n` for N = 1 to 10 and records `field.frame.height` after each. XCUITest clips an element's frame to the part that is visible above the keyboard, so a field that slides under the keyboard stops growing on screen. On the base code the height is 160, 200, 219, 219 from line 3 on, so the check fails; with the fix it grows by 40 each line to 399.

### 9. Test tooling

- `ios.mjs test` gets `--runtime <version>` (for example `26.3`). It picks the installed iOS runtime whose version equals it or starts with `<version>.`, and that runtime's first iPhone device type. The simulator for a named runtime is `pi-ios-test@<version> <repoRoot>`; the default stays `pi-ios-test <repoRoot>`. `prune-simulators` matches both name forms (`/^pi-ios-test(?:@[0-9.]+)? (\/.*)$/`). With no such runtime it fails with `No iOS <version> simulator runtime is installed.`
- New subcommand `ios.mjs simulator [--runtime <version>]`: makes sure the simulator exists and is booted, and prints its UDID.
- The Swift warning check and `lint` also cover `PiNotifications/`.
- `signing` checks the third target and the third entitlement file (spec `ios-app`).
- The README documents `--runtime`, `simulator`, the extension, the keychain group and why the notification test runs on iOS 26.3.

### 10. The tap test

New Playwright test in `apps/desktop/tests/production/ios-app.spec.ts`, `a notification tap opens its thread from the background and from a cold launch`, built like `the simulator app pairs, follows a thread and reconnects`: build first, local relay, desktop rig with thread "Alpha", phone access on, pairing payload. It reads Alpha's id as `<workspace id>:<session id>` from `getDesktopState`, gets the UDID from `ios.mjs simulator --runtime 26.3`, starts `ios.mjs test --no-build --runtime 26.3 --only PiUITests/DesktopE2ETests/testNotificationTapOpensItsThread --env PI_E2E_PAYLOAD=<payload>`, clicks Allow in the desktop's "Allow this phone?" dialog, and then, until the test process ends, writes the payload of the spec to a temporary `.apns` file and runs `xcrun simctl push <udid> me.kirsteins.pi <file>` every 5 seconds. It expects exit code 0 within 600 seconds.

`DesktopE2ETests.testNotificationTapOpensItsThread` launches without `PI_TEST_SEAMS`, so the real permission prompt shows. It pairs like `testPairsFollowsAndReconnects`, waits for the Alpha row, taps Springboard's `Allow` button (30 seconds), presses Home, waits up to 60 seconds for a Springboard element whose label contains `needs your attention`, taps it, and checks `app.wait(for: .runningForeground, timeout: 15)`, `app.navigationBars["Alpha"]` within 30 seconds, and `app.state == .runningForeground` 3 seconds later. Then it calls `app.terminate()` and repeats the wait, the tap and the checks, with 90 seconds for the navigation bar, because the cold app reconnects first.

## Spikes

All spikes ran outside the worktree, in `/tmp/pnf`, on 2026-12-22 with Xcode 27.0.

1. **The async delegate crashes; the completion-handler form does not.** A throwaway app (`/tmp/pnf/spike`, Swift 6, strict concurrency) with the exact `nonisolated ... didReceive ... async` method and a local notification: a UI test tapped the banner from the background and from a cold launch (iOS 26.3 simulator). Both crashed (`Spike-2026-12-22-082148.ips`, `Spike-2026-12-22-083447.ips`) with the stack in Decision 1. With the completion-handler form, both tests passed and the tapped thread id reached the main actor.
2. **The real app crashes the same way, and the fix holds.** A copy of `apps/ios` (asking for notification permission in the demo too) with a UI test that taps a banner of a `simctl push` from the background: it crashed with the same stack (`Pi-2026-12-22-090108.ips`). With the code of Decision 1 it built under the repository's settings and the test passed with no crash report.
3. **Rust seals, CryptoKit opens.** A Rust program with `curve25519-dalek` 5.1.0, `hkdf` 0.13.0, `chacha20poly1305` 0.11.0 and `sha2` 0.11.3 (the lockfile versions, built offline) sealed `{"title":"Fix login","body":"Approve the design?"}` for `w1:s1`. A Swift script with CryptoKit opened it to the same JSON. Opening with `w1:s2` as authenticated data failed.
4. **The iOS 27.0 simulator never shows the notification permission alert.** On two fresh iOS 27.0 simulators, `requestAuthorization` never returned and no alert showed. On an iOS 26.3 simulator the alert showed at once. So the tap test runs on iOS 26.3.
5. **`simctl push` never runs a Notification Service Extension.** The spike app had an extension (registered, `pluginkit` lists it). A `simctl push` with `"mutable-content":1` showed the original text; SpringBoard's log shows the push going straight to the notification list, and the extension never started. So no simulator check can see the extension's text; only its logic is checked (Decision 6).
6. **The keychain group works with simulator signing, and an old item moves.** With `CODE_SIGN_IDENTITY=-` and no team, both the app and the extension binaries carry `keychain-access-groups` `FN5YR78T7X.me.kirsteins.spike.shared`, and `SecItemAdd` into that group returned 0. A build without the entitlement saved an item (group `FN5YR78T7X.me.kirsteins.spike`); after updating to a build with it, a query without a group found the item, and re-saving put it into the shared group, where a query with the group found it.
7. **The New thread field.** In a copy of the app, typing 12 lines into the field with Accessibility Large text (portrait, iPhone 18 Pro, iOS 27.0) hid lines 9 to 12 behind the keyboard; the field's on-screen height stopped at 219 points from line 5. `.defaultScrollAnchor(.bottom, for: .sizeChanges)` changed nothing. The `ScrollViewReader` of Decision 8 kept the field's bottom at y=565 above the keyboard's top at y=590, the height grew to 399, and a screenshot showed lines 4 to 12 and the caret. With the default text size in portrait the field does not reach the keyboard, and in landscape a 10-line field cannot fit above it.
8. **Existing App Store Connect data.** The lead found no TestFlight crash submissions and no diagnostic signatures for builds 46, 50 and 53. The spikes explain the crash without them.
9. **The keychain move works through a debug seam, not in the test runner.** A UI test runner given its own `keychain-access-groups` entitlement still got `-34018` (missing entitlement) for every keychain call, so no runner-side keychain test is possible. In the spike app built with the shared group, an explicit `SecItemAdd` into the app's own application-identifier group (`FN5YR78T7X.me.kirsteins.spike`) returned 0, and on the next launch a query without a group found it there and re-saving moved it to `FN5YR78T7X.me.kirsteins.spike.shared`. So a debug seam in the app can fake an older pairing (Decision 7).

## Risks / Trade-offs

- [The extension's wiring cannot be checked on the simulator (spike 5)] -> Its logic is a pure function with two focused tests on the Rust fixture. The user checks the real notification text on the TestFlight build.
- [Xcode Cloud may not register the new App ID `me.kirsteins.pi.notifications` by itself] -> Run `pnpm ios:testflight` on the branch before merging. If signing fails, register the App ID through the App Store Connect API and run it again (the user approved this on 2026-12-22).
- [The relay change needs a redeploy] -> The existing deploy scenario fails until `apps/relay/README.md` records a smoke run of the new bundle, so the redeploy is part of this change (tasks section 9, approved by the user on 2026-12-22). It follows the earlier relay redeploys: the Cloudflare MCP tools, the same `ROOM` binding, no migration, and `keep_bindings: ["secret_text"]` so the APNs secrets stay.
- [A pairing saved by an older build stays outside the shared group if the move fails] -> The extension then shows the generic text, which is the safe fallback. Re-pairing fixes it. The move itself is checked on the simulator through the debug seam.
- [The tap test depends on an installed iOS 26.3 simulator runtime] -> `ios.mjs` fails with a clear message when it is missing.
- [Sealed notices can be replayed by the relay for the same thread] -> They only show text the phone was already sent for that thread. Accepted.

## Review bar

The scenario checks prove:

- Crash and tap: on the real app (iOS 26.3 simulator, paired with a real desktop over a local relay), a tap on a pushed notification opens its thread and the app keeps running, from the background and from a cold launch.
- Sealing: the desktop's sealed value for a real stored pairing equals the shared fixture; the cut to 80 and 240 characters; another thread or another phone key opens nothing.
- Opening: the Swift extension logic opens the Rust fixture to the title and reason, and keeps the generic text and the thread for every failure case listed in the spec.
- Bridge: the relay text holds only `type`, `token`, `thread` and `sealed`, no readable title or reason, and `sealed` opens for the confirmed phone.
- Relay: the exact APNs bodies with and without `sealed`, the refusal of invalid `sealed` values, and that neither the token, the thread id nor the sealed value is stored or logged.
- Desktop: the phone sink gets the same title and body as the desktop notification, and the bridge process gets them as the push input.
- Keychain move: a pairing saved in the app's own keychain group, as older builds did, ends up in the shared group, and the app stays paired.
- New thread: with Accessibility Large text in portrait, the field keeps growing above the keyboard.
- Signing: the three targets' settings and the three entitlement files.

Not proven by a check (accepted risk):

- That iOS runs the extension for a real APNs push, reads the shared keychain item on a device, and shows the text; `NotificationService.didReceive` itself. The user checks this on TestFlight.
- The move for a pairing written by a real older build (the check fakes it with an explicit write into the same group; spike 6 proved the real upgrade).
- The keyboard fix in landscape, on iPad and with other text sizes.
- The tap on the iOS 27.0 simulator (no permission alert there).
- Xcode Cloud signing of the new extension and the relay redeploy, which are rollout steps.

## Open Questions

None. On 2026-12-22 the user approved both rollout steps: redeploying the hosted relay, and registering the App ID `me.kirsteins.pi.notifications` if Xcode Cloud signing needs it.
