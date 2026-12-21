## Why

The phone app is closed most of the time. When a thread waits for the user, nobody sees the card, and agents wait for hours. A push notification on the paired iPhone fixes this. This change is backlog task TASK-360.12, part of the iOS companion epic TASK-360.

## What Changes

- The phone core sends its APNs device token to the desktop over the encrypted channel, at once and again on every new session, and never in the demo. The iOS app asks for notification permission once per launch when it is paired and not in the demo, registers for remote notifications only after a yes, and passes the token to the core as hex.
- The desktop bridge keeps the token in the phone's saved record and sends a `push` message to the relay for the confirmed phone. `push_registration` never reaches main. Revoking the phone deletes the record, and the token with it.
- The desktop pushes to the phone exactly for the thread events that its notification decision (spec `desktop-notifications`) picks for the macOS notification, with the same target thread. The decision moves out of `NotificationManager` into one Electron-free module, `ThreadNotifier`, which hands each pick to the desktop notification and, through `phonePushSink`, to the running bridge process as a `push` input. The moved code still names no lifecycle role or stage.
- On `push`, the relay builds the notification itself, with fixed generic text and the thread id, signs it with an ES256 JWT that it reuses, calls APNs, and answers with `push-result`. It sends nothing for an invalid push or a phone's push. It stores no token, and its log output holds neither the token nor the thread id.
- The relay limits pushes per room: a burst of 10, then one more per minute, also across desktop sockets of the room.
- The relay reads its APNs settings from `APNS_KEY`, `APNS_KEY_ID` and `APNS_ENVIRONMENT`. `production` and `sandbox` pick the APNs host. Without a valid setting, push is off.
- A tapped notification opens its thread in the phone core, also on a cold launch, and is ignored without credentials. The iOS app passes the tap's thread id to the core, holding it until the core is attached.
- The iOS app gets the `aps-environment` entitlement (Debug `development`, Release `production`).

Not in this change: rich notification content or a notification service extension, changes to the desktop's macOS notification rules, several phones per desktop (TASK-360.29), App Attest changes, queuing a push while the desktop is offline from the relay, and forgetting a token that APNs reports as unregistered. The bare iOS system calls (the real permission prompt, `registerForRemoteNotifications`, the `AppDelegate` callbacks and `RootView` calling the registrar) and real delivery to an iPhone are only compiled or not checked here; the user checks them on the TestFlight build.

## Rollout (not acceptance criteria)

These are one-time operational steps. The implementer does them after every scenario passes. They are not scenarios, because the epic forbids live-relay runs as checks (user rule of 2026-12-17). They are tasks in `tasks.md` (section 6).

- Set the Worker secrets `APNS_KEY` (from the login keychain), `APNS_KEY_ID` and `APNS_ENVIRONMENT` `production` on the hosted relay `pi-relay` through the Cloudflare MCP tools.
- Redeploy `pi-relay` through the Cloudflare MCP tools with the dry-run bundle, and run the live smoke run with `--push`.
- Record the deploy in the relay README's `## Deployed run`, with no key material.
- Reword backlog criterion #2 of TASK-360.12 to: "When the desktop's notification rules pick an event of a thread (a card opens, a warning or error notice shows, or a run fails), the paired phone with notifications on gets one push within 10 seconds, also while the app is closed. A normal finish never pushes. Worker threads never push. A lead waiting for merge pushes only through its merge card."

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `relay`: the `push` control message, its rate limit per room, and APNs settings from Worker secrets.
- `desktop-remote-bridge`: the bridge keeps the phone's push token, sends `push` to the relay, and forgets the token on revoke.
- `remote-client-core`: the core sends the push token on every session and opens a tapped notification's thread.
- `desktop-notifications`: the phone push follows the same decision as the desktop notification, and the moved rules still name no lifecycle roles or stages.
- `ios-app`: the app maps its push token and taps to core events and asks for permission once when paired, and the signing check includes the `aps-environment` entitlement.

## Impact

- `apps/relay/src/worker.ts`, new `apps/relay/src/push.ts`, `apps/relay/src/limits.ts`, `apps/relay/src/attest.ts` (exports), `apps/relay/test/wrangler-dev.mjs`, new `apps/relay/test/push.test.mjs`, `apps/relay/scripts/smoke.mjs`, `apps/relay/README.md`.
- `crates/pi-remote-node/src/bridge.rs` and `io.rs`, its generated TypeScript, `crates/pi-remote-node/tests/bridge.rs`.
- `crates/pi-remote-core/src/app.rs` and `effects.rs` (its Swift and TypeScript types are regenerated at build time, not committed), new `crates/pi-remote-core/tests/push.rs`.
- `apps/desktop/electron/platform/notification-manager.ts`, new `apps/desktop/electron/platform/thread-notifier.ts`, `apps/desktop/electron/main.ts`, `apps/desktop/electron/remote/remote-bridge-owner.ts`, new `apps/desktop/tests/unit/thread-notifier.spec.ts`.
- `apps/ios/Pi/PiApp.swift`, new `apps/ios/Pi/Shell/PushNotifications.swift`, new `apps/ios/Pi/Shell/PushRouting.swift`, new `apps/ios/PiUITests/PushRoutingTests.swift`, `apps/ios/project.yml`, `apps/ios/Pi/Pi.entitlements`, `apps/ios/Pi/PiRelease.entitlements`, `apps/ios/scripts/ios.mjs` (`signing`), `apps/ios/README.md`.
- Rollout only: the hosted relay `pi-relay` on Cloudflare gets a new bundle and three secrets.
