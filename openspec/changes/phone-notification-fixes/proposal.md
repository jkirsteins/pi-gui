## Why

The pi-gui iPhone app crashes every time the user taps a notification, whether the app was closed or in the background. Every notification says only "A thread needs your attention.", so the user cannot tell which thread needs them or why. On the New thread screen, the text the user types slides behind the keyboard once the field grows.

## What Changes

- Tapping a notification no longer crashes the app. The tap opens the thread the notification is about, from a cold launch and from the background.
- The desktop seals the thread title and the reason (the same title and text it shows in its own notification) for the paired phone, with a key that both sides derive from their pairing keys. The relay and Apple only see the sealed bytes.
- The relay forwards the sealed value to APNs with `mutable-content`, checks its size and format, and never stores or logs it. The visible alert text it sends stays the generic text.
- A new Notification Service Extension on the phone opens the sealed value and shows "<thread title>" with "<reason>". When it cannot open it, the generic text stays, and a tap still opens the thread.
- The app keeps its pairing in a keychain group that the extension can read. An existing pairing moves to that group on the next launch, so the user does not pair again.
- On the New thread screen, the field stays above the keyboard while it grows.
- `ios.mjs test` can run on a named iOS runtime, because the iOS 27.0 simulator never shows the notification permission alert.

Not changing: when notifications are sent, the pairing flow, and the rule that the relay never sees thread content.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: a tapped notification opens its thread with no crash; the notification extension shows the title and the reason or the generic text; the New thread field stays above the keyboard; signing covers the extension and the shared keychain group.
- `remote-protocol`: the desktop seals a notice's title and reason for one phone.
- `desktop-remote-bridge`: the bridge's `push` to the relay carries the sealed notice and no readable title or reason.
- `relay`: the relay forwards the sealed notice to APNs with `mutable-content`, validates it, and never stores or logs it.
- `desktop-notifications`: the phone push carries the same title and body as the desktop notification.

## Impact

- iOS app: `apps/ios/Pi/Shell/PushNotifications.swift`, `apps/ios/Pi/Shell/Keychain.swift`, `apps/ios/Pi/Views/NewThreadSheet.swift`, the entitlement files, `apps/ios/project.yml`, a new `apps/ios/PiNotifications/` extension target, `apps/ios/scripts/ios.mjs` (signing, lint paths, warning check, `--runtime`, `simulator`), new UI tests.
- Rust: `crates/pi-remote-protocol` (new `notice` module; `hkdf` and `chacha20poly1305` become direct dependencies, both already in `Cargo.lock`), `crates/pi-remote-node` (`BridgeInput::Push` gains `title` and `body`), the generated TypeScript of the bridge.
- Relay: `apps/relay/src/push.ts`, `apps/relay/src/worker.ts`, `apps/relay/test/push.test.mjs`. The hosted relay is redeployed, and `apps/relay/README.md` gets a new deployed-run entry.
- Desktop: `apps/desktop/electron/platform/thread-notifier.ts`, `apps/desktop/electron/remote/remote-bridge-owner.ts`, their unit tests, and `apps/desktop/tests/production/ios-app.spec.ts`.
- Apple: a new App ID `me.kirsteins.pi.notifications` for the extension, used by Xcode Cloud's managed signing.
