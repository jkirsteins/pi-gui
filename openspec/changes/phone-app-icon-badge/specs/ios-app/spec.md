## ADDED Requirements

### Requirement: The app asks for badge permission and lets a foreground push set the badge

The app SHALL ask for notification permission with the options alert, sound and badge (`PushRouting.authorizationOptions`). For a push that arrives while the app is in the foreground, `AppDelegate` SHALL implement `userNotificationCenter(_:willPresent:withCompletionHandler:)` and pass `PushRouting.foregroundPresentation`, which SHALL be exactly the badge option: the push sets the badge and shows no banner, list entry or sound.

#### Scenario: The permission includes the badge and a foreground push only sets the badge

- **WHEN** the test reads `PushRouting.authorizationOptions` and `PushRouting.foregroundPresentation`
- **THEN** the first equals `[.alert, .sound, .badge]` and the second equals `[.badge]`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testPermissionIncludesTheBadgeAndAForegroundPushOnlySetsTheBadge`

### Requirement: A silent push removes the notifications of the threads that stopped waiting

The app SHALL declare the background mode `remote-notification`. `AppDelegate` SHALL implement `application(_:didReceiveRemoteNotification:fetchCompletionHandler:)`; with a `done` list of thread ids it SHALL call `NotificationSweeper.dismiss(done:)`, which removes exactly the delivered notifications whose `userInfo["thread"]` is in the list.

#### Scenario: The background mode is declared and dismiss removes only the done threads

- **WHEN** the test reads `UIBackgroundModes` from the app's Info.plist, and a `NotificationSweeper` over a fake center with delivered notifications n1 (thread `w1:a`), n2 (`w1:b`), n3 (`w1:a`) and n4 (no thread) gets `dismiss(done: ["w1:a","w1:c"])`
- **THEN** `UIBackgroundModes` contains `remote-notification`, and the fake center is asked to remove exactly n1 and n3
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testBackgroundModeIsDeclaredAndDismissRemovesOnlyTheDoneThreads`

### Requirement: While the app is online and current, it removes the notifications of threads that do not wait

When `waiting_threads` of the core's view is not nil, the app SHALL call `NotificationSweeper.sweep(waiting:)`, which removes exactly the delivered notifications that have a `userInfo["thread"]` not in the list.

#### Scenario: The sweep keeps the waiting threads' notifications and removes the rest

- **WHEN** a `NotificationSweeper` over a fake center with delivered notifications n1 (thread `w1:a`), n2 (`w1:b`), n3 (`w1:c`) and n4 (no thread) gets `sweep(waiting: ["w1:b"])`, and then `sweep(waiting: [])` on a center holding only n2
- **THEN** the fake center is asked to remove exactly n1 and n3, and then exactly n2
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testSweepKeepsWaitingThreadsAndRemovesTheRest`
