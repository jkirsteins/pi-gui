## Why

When the user is away from the desktop with only the iPhone, a simple question such as the merge card ("PR #21 is ready. Merge it?") still needs the app opened, the thread found and the card answered. The desktop sidebar already answers such questions in one click. The phone notification for the same card should offer the same options, so the user can merge or defer from the lock screen. The sidebar and the phone must stay in step as quick answers change, so both must read one rule and one switch.

## What Changes

- The experimental switch "Answer simple questions from the sidebar" becomes "Answer simple questions from the sidebar and phone notifications". Main now keeps it in its saved state, so the phone push can read it. It stays off by default.
- When the desktop pushes a notification for a card that the sidebar would answer (the thread's one pending dialog is a marked select with two or three options) and the switch is on, the sealed notice also carries the card: the thread that owns it, its request id and its options. The relay and Apple still see only the sealed value.
- The phone's notification extension turns such a notice into a notification with one action per option, in order. Each action needs the phone to be unlocked.
- Choosing an action answers the card on the desktop without opening the app. The app sends the same `answer` command (option index, no text) that the thread screen sends, over a fresh session with the desktop, from the background or from a cold launch.
- When the answer does not land (the desktop is offline or does not answer in time, the card is already answered or replaced, or the desktop refuses it), the phone posts a follow-up notification that says so. A tap on it opens the thread.
- While the switch is off, the phone notification has no actions. It still shows the thread title and the question, and a tap opens the thread.

Not changing: the macOS desktop notification, which cards are marked as quick answers, when notifications are sent, the pairing flow, and the rule that the relay and Apple never see thread content. The relay code does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-quick-answers`: the switch has its new name and covers phone notifications.
- `desktop-notifications`: the phone push carries the quick answer of the card exactly when the sidebar would show it.
- `desktop-remote-bridge`: the bridge seals the quick answer into the `push` it sends the relay, and leaves it out when the sealed value would be too long.
- `remote-client-core`: the core sends an answer chosen on a notification over a fresh session and reports whether it landed.
- `ios-app`: the notification extension adds one action per option; an action answers the card from the background or a cold launch; a failed answer posts a follow-up notification.

## Impact

- Desktop: `apps/desktop/contracts/desktop-state.ts`, `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/persistence/app-store-persistence.ts`, the IPC and preload files, `apps/desktop/src/features/threads/quick-answers-preference.ts` (removed), `sidebar.tsx`, `settings-experimental-section.tsx`, the i18n messages, `apps/desktop/electron/platform/thread-notifier.ts`, `apps/desktop/electron/remote/remote-bridge-owner.ts`, their tests, and `apps/desktop/tests/production/ios-app.spec.ts`.
- Rust: `crates/pi-remote-protocol/src/notice.rs` (an optional `quick` field), `crates/pi-remote-node` (`BridgeInput::Push` gains `quick`; the generated TypeScript is regenerated), `crates/pi-remote-core` (a new event and a new effect; the Swift types are generated at build time by `ios.mjs build` into the git-ignored `apps/ios/generated`, so no Swift file is committed; the `typegen` test checks them).
- iOS: `apps/ios/PiNotifications/NoticeOpener.swift`, `NotificationService.swift`, `apps/ios/Pi/Shell/PushNotifications.swift`, `PushRouting.swift`, `CoreShell.swift`, `apps/ios/Pi/PiApp.swift`, `apps/ios/Pi/PiWindow.swift`, a new fixture and new UI tests.
- No relay change and no relay redeploy. No new App ID. Users get the phone side with the next TestFlight build.
