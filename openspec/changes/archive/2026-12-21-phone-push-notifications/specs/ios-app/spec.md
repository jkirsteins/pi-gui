## ADDED Requirements

### Requirement: The app passes its push token and tapped notifications to the core

The app SHALL turn each APNs device token into the core event `pushToken` with the token as lowercase hex, and a tapped notification's `thread` value into the core event `notificationOpened`. Events that come before the core is attached SHALL wait and reach it in order once it is attached. This mapping SHALL live in `apps/ios/Pi/Shell/PushRouting.swift`, which imports only `Foundation` and `PiRemoteTypes`, so a focused test checks it without the permission prompt or APNs.

#### Scenario: A device token and a tap become core events, in order after attach

- **WHEN** `PushRouting.tokenEvent` gets the bytes `00 ab ff 10`, `PushRouting.tapEvent(userInfo:)` gets `{"aps": {...}, "thread": "w1:s1"}`, then a user info with no `thread`, then one whose `thread` is the number 5, and a `PushEventBuffer` gets the token event and the tap event before `attach` and one more tap event after it
- **THEN** the token event equals `Event.pushToken(token: "00abff10")`, the tap event equals `Event.notificationOpened(thread: "w1:s1")`, and the other two tap events are nil
- **AND** the attached sink receives the token event, the first tap event and the second tap event, in this order, and nothing before `attach`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testTokenAndTapBecomeCoreEventsInOrderAfterAttach`

### Requirement: The app asks for notification permission once it is paired, and registers only when allowed

`PushRegistrar` (`apps/ios/Pi/Shell/PushRouting.swift`) SHALL ask its notification center for permission once per launch, the first time the view shows the thread list with a connection other than the demo, and never when the environment has `PI_TEST_SEAMS=1`. When permission is granted, it SHALL register for remote notifications. When it is refused, it SHALL NOT register.

#### Scenario: Permission is asked once when paired, and registration follows only a yes

- **WHEN** a `PushRegistrar` with a recording fake center that grants permission sees, in order, the pairing screen, the thread list in the demo, the thread list while online, and the thread list while online again
- **THEN** the fake records exactly one permission request, after the third view, and then exactly one registration
- **WHEN** a `PushRegistrar` with a fake center that refuses sees the thread list while online
- **THEN** the fake records one permission request and no registration
- **WHEN** a `PushRegistrar` with the environment `PI_TEST_SEAMS=1` sees the thread list while online
- **THEN** the fake records no request and no registration
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testPermissionIsAskedOnceWhenPairedAndRegistrationFollowsOnlyAYes`

## MODIFIED Requirements

### Requirement: The app is development-signed for team FN5YR78T7X with the App Attest entitlement

The `Pi` target SHALL use automatic signing with team `FN5YR78T7X` and bundle id `me.kirsteins.pi`. Its entitlements SHALL hold only `com.apple.developer.devicecheck.appattest-environment` and `aps-environment`: both `development` in Debug (`Pi/Pi.entitlements`), both `production` in Release (`Pi/PiRelease.entitlements`). `PiUITests` SHALL have no team. Simulator builds SHALL stay signed to run locally with no team.

#### Scenario: Only the app target signs with the team and the App Attest entitlement

- **WHEN** `node apps/ios/scripts/ios.mjs signing` generates the project and reads the build settings of both targets in Debug and Release, and the files `apps/ios/Pi/Pi.entitlements` and `apps/ios/Pi/PiRelease.entitlements`
- **THEN** target `Pi` has `DEVELOPMENT_TEAM` `FN5YR78T7X`, `CODE_SIGN_STYLE` `Automatic` and `PRODUCT_BUNDLE_IDENTIFIER` `me.kirsteins.pi` in both configurations
- **AND** target `Pi` has `CODE_SIGN_ENTITLEMENTS` `Pi/Pi.entitlements` in Debug and `Pi/PiRelease.entitlements` in Release
- **AND** `Pi.entitlements` holds exactly two keys, `com.apple.developer.devicecheck.appattest-environment` and `aps-environment`, both with the value `development`, and `PiRelease.entitlements` holds exactly those two keys, both with the value `production`
- **AND** target `PiUITests` has an empty `DEVELOPMENT_TEAM` in both configurations
- **AND** the command exits 0, and it exits 1 when any of these differs
- **Verified by:** `node apps/ios/scripts/ios.mjs signing`
