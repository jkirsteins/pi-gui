## ADDED Requirements

### Requirement: The app asks for badge permission and lets a foreground push set the badge

The app SHALL ask for notification permission with the options alert, sound and badge (`PushRouting.authorizationOptions`). For a push that arrives while the app is in the foreground, `AppDelegate` SHALL implement `userNotificationCenter(_:willPresent:withCompletionHandler:)` and pass `PushRouting.foregroundPresentation`, which SHALL be exactly the badge option: the push sets the badge and shows no banner, list entry or sound.

#### Scenario: The permission includes the badge and a foreground push only sets the badge

- **WHEN** the test reads `PushRouting.authorizationOptions` and `PushRouting.foregroundPresentation`
- **THEN** the first equals `[.alert, .sound, .badge]` and the second equals `[.badge]`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testPermissionIncludesTheBadgeAndAForegroundPushOnlySetsTheBadge`

### Requirement: A silent push removes the notifications of the threads that stopped waiting

The app SHALL declare the background mode `remote-notification`. `AppDelegate` SHALL implement `application(_:didReceiveRemoteNotification:fetchCompletionHandler:)`; with a `done` list of thread ids it SHALL call `NotificationSweeper.dismiss(threads:)`, which removes exactly the delivered notifications whose `userInfo["thread"]` is in the list.

#### Scenario: The built app declares the background mode and dismiss removes only the listed threads

- **WHEN** the app is built, its built Info.plist is read, and a `NotificationSweeper` over a fake center with delivered notifications n1 (thread `w1:a`), n2 (`w1:b`), n3 (`w1:a`) and n4 (no thread) gets `dismiss(threads: ["w1:a","w1:c"])`
- **THEN** the build fails unless the built `UIBackgroundModes` contains `remote-notification`, and the fake center is asked to remove exactly n1 and n3
- **Verified by:** `node apps/ios/scripts/ios.mjs build && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/PushRoutingTests/testDismissRemovesOnlyTheListedThreads`

### Requirement: While the app is active, online and current, it removes the notifications of threads that do not wait

When `settled_threads` of the core's view is not nil, and again each time the app becomes active, the app SHALL call `NotificationSweeper.dismiss(threads:)` with it. A dismiss whose task was cancelled while it waited for the delivered notifications SHALL remove nothing.

#### Scenario: A cancelled dismiss removes nothing

- **WHEN** a `NotificationSweeper` over a fake center whose lookup of delivered notifications waits until the test releases it gets `dismiss(threads: ["w1:a"])` in a task, the test cancels that task and then releases the lookup, which returns n1 (thread `w1:a`)
- **THEN** the fake center is asked to remove nothing
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testCancelledDismissRemovesNothing`
