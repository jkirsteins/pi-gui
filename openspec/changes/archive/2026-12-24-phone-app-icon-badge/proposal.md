## Why

People who follow their pi-gui threads from the iPhone app cannot see from the home screen whether a thread waits for them. A badge on the app icon answers that at a glance. A badge that goes stale is worse than no badge, so the number must stay right while the phone app is closed. For the same reason, a notification for a question the user already answered should go away from the phone.

## What Changes

- The desktop counts the threads that the phone's thread list marks "Needs you". This is the badge count.
- Every phone push for a thread carries the current count.
- The desktop watches the count and the set of waiting threads. When the count changes, or a thread stops waiting, the desktop sends one silent update. The update carries the count and the ids of the threads that stopped waiting.
- The bridge sends that update only when the phone is out of date: after a change, after the relay connection comes back, or for a new push token.
- The relay passes the count to Apple as `aps.badge`. A new relay message `badge` sends a push with `aps.badge`, and with `content-available` and the stopped thread ids when there are any. It has no alert text and no sound. A count of 0 clears the badge.
- The phone app asks for badge permission together with alert and sound. A push that arrives while the app is open updates the badge and still shows nothing.
- The phone app gets the background mode `remote-notification`. A silent update wakes it in the background, and it removes the delivered notifications of the threads that stopped waiting.
- While the app runs online with current data, it removes every delivered notification whose thread does not wait.
- Not changing: the alert text, the sealed title and reason, and the "Needs you" marks in the thread list.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-notifications`: the phone push carries the badge count, and a new watcher sends the count and the stopped threads.
- `desktop-remote-bridge`: the bridge's relay `push` carries the badge, and a new `badge` input sends silent updates when the phone is out of date.
- `relay`: the relay forwards the badge to APNs and sends silent badge and dismiss pushes.
- `remote-client-core`: the phone core's view lists the waiting threads when its data is current.
- `ios-app`: badge permission, foreground badge, background dismiss, and the in-app sweep.

## Impact

- `apps/desktop/electron/remote/phone-badge.ts` (new), `apps/desktop/electron/platform/thread-notifier.ts`, `apps/desktop/electron/remote/remote-bridge-owner.ts`, `apps/desktop/electron/main.ts`.
- `crates/pi-remote-node/src/io.rs`, `crates/pi-remote-node/src/bridge.rs`, and the generated TypeScript types of `pi-remote-node`.
- `crates/pi-remote-core/src/view.rs`, `crates/pi-remote-core/src/app.rs`. The Swift types are generated at build time by `ios.mjs generate` and are not checked in.
- `apps/relay/src/push.ts`, `apps/relay/src/worker.ts`.
- `apps/ios/project.yml`, `apps/ios/Pi/Info.plist`, `apps/ios/Pi/Shell/PushNotifications.swift`, `apps/ios/Pi/Shell/PushRouting.swift`, `apps/ios/Pi/Views/RootView.swift`.
- Privacy: the relay sees the badge count and the ids of threads that stopped waiting in clear text. Thread ids already pass in clear text on alert pushes. iOS reads `aps` before any app code runs, so the count cannot be sealed. The user accepted this.
- Old and new parts work together: an old relay ignores the `badge` field and the `badge` message, and an old desktop sends neither.
