## 1. Relay

- [x] 1.1 Write the test "a badge rides on a push a silent push carries only the badge and the stopped threads and invalid values reach no apns" in `apps/relay/test/push.test.mjs` first, and see it fail.
- [x] 1.2 In `apps/relay/src/push.ts`, add `validBadge(badge: unknown): badge is number` (an integer from 0 to 9999) and `validDone(done: unknown): done is string[]` (1 to 20 strings, each `validThread`). Give `sendPush` an optional `badge?: number`, added as the last key inside `aps`. Add `sendBadge(settings, token, badge, done?)` with the bodies of design D4, `apns-push-type: alert` and `apns-priority: 10`. Share the request and answer code with `sendPush`.
- [x] 1.3 In `apps/relay/src/worker.ts` `control`, read `badge` and `done`. `push` rejects an invalid `badge` when one is present. Handle `type: "badge"` on the same `pushChain`, with the same token check and `push-result` answers, but with its own `badgeBucket` and `spendBadgeToken` (design D5).
- [x] 1.3a Write the test "an empty silent bucket refuses no alert and alerts spend no silent pushes" in `apps/relay/test/push.test.mjs` first. In `apps/relay/src/limits.ts`, add `BADGE_BURST = 30`, `BADGE_REFILL_MS = 10000`, `spendToken(bucket, now, burst, refillMs)` and `spendBadgeToken`, and make `spendPushToken` call `spendToken`.
- [x] 1.4 Keep the existing push tests passing unchanged.

## 2. Bridge

- [x] 2.1 Write the test `a_badge_text_goes_out_only_when_the_phone_is_out_of_date` in `crates/pi-remote-node/tests/bridge.rs` first. Update `a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it` and its helpers (`push_input`, `assert_sealed`) for the `badge` key.
- [x] 2.2 In `crates/pi-remote-node/src/io.rs`, add `badge: u32` to `BridgeInput::Push` and add `BridgeInput::Badge { count: u32, done: Vec<String> }`. Regenerate the generated TypeScript types so `generated_types_match_the_rust_io` passes.
- [x] 2.3 In `crates/pi-remote-node/src/bridge.rs`, add the fields and the end-of-`handle` rule of design D3. Revoke clears the unsent `done` ids.

## 3. Desktop

- [x] 3.1 Write `apps/desktop/tests/unit/phone-badge.spec.ts` with the test "the waiting count and the stopped threads reach the bridge on every change and after a bridge restart" first. Update "a pick reaches the running bridge process as a push input" in `apps/desktop/tests/unit/thread-notifier.spec.ts`.
- [x] 3.2 Add `apps/desktop/electron/remote/phone-badge.ts` with `waitingThreads`, `waitingThreadCount`, `watchPhoneBadge` and `phoneBadgeSink` (design D1, D2).
- [x] 3.3 Add `setBadge(update)` to `RemoteBridgeOwner`, and post the stored count with `done: []` after the start message of a new bridge process.
- [x] 3.4 Add `badge` to `PhonePush` and set it in `ThreadNotifier.start` with `waitingThreadCount(state)`. Pass it through `pushToPhone`.
- [x] 3.5 In `apps/desktop/electron/main.ts`, start `watchPhoneBadge(store, phoneBadgeSink(() => remoteBridgeOwner))` next to the `ThreadNotifier` and stop it in `stopNotifications`.

## 4. Phone core

- [x] 4.1 Write `waiting_threads_follow_the_mirror_only_while_it_is_current` in `crates/pi-remote-core/tests/mirror.rs` first.
- [x] 4.2 Add `waiting_threads: Option<Vec<String>>` to `ViewModel` (`crates/pi-remote-core/src/view.rs`) and fill it in `view` (`crates/pi-remote-core/src/app.rs`) as design D6 says. The Swift types are generated at build time (`apps/ios/generated/` is not checked in); make sure the typegen test passes.

## 5. iOS

- [x] 5.1 Write `testPermissionIncludesTheBadgeAndAForegroundPushOnlySetsTheBadge`, `testBackgroundModeIsDeclaredAndDismissRemovesOnlyTheDoneThreads` and `testSweepKeepsWaitingThreadsAndRemovesTheRest` in `apps/ios/PiUITests/PushRoutingTests.swift` first, with a recording fake `DeliveredNotifications`.
- [x] 5.2 In `apps/ios/Pi/Shell/PushRouting.swift`, add `authorizationOptions`, `foregroundPresentation`, `idsToRemove`, the `DeliveredNotifications` protocol and `NotificationSweeper` (design D7). Use `authorizationOptions` in `SystemPushCenter.requestAuthorization`.
- [x] 5.3 In `apps/ios/Pi/Shell/PushNotifications.swift`, add `SystemDeliveredNotifications`, `willPresent` and `didReceiveRemoteNotification` on `AppDelegate` (design D7). Update the `AppDelegate` comment.
- [x] 5.4 In `apps/ios/project.yml`, add `UIBackgroundModes: [remote-notification]` to the app's Info.plist properties, and regenerate `apps/ios/Pi/Info.plist`.
- [x] 5.5 In `apps/ios/Pi/Views/RootView.swift`, add `.task(id: core.view.waitingThreads)` that calls `sweep(waiting:)` when it is not nil.
- [x] 5.6 Run `node apps/ios/scripts/ios.mjs guardrails` and `node apps/ios/scripts/ios.mjs build`.
