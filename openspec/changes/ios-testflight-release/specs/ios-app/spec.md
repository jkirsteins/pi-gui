## MODIFIED Requirements

### Requirement: The app is development-signed for team FN5YR78T7X with the App Attest entitlement

The `Pi` target SHALL use automatic signing with team `FN5YR78T7X` and bundle id `me.kirsteins.pi`. In Debug it SHALL use `Pi/Pi.entitlements`, which holds only `com.apple.developer.devicecheck.appattest-environment` set to `development`. In Release it SHALL use `Pi/PiRelease.entitlements`, which holds only the same key set to `production`. The `PiUITests` target SHALL have no team, so no build registers another App ID. Simulator builds SHALL stay signed to run locally with no team.

#### Scenario: Only the app target signs with the team and the App Attest entitlement

- **WHEN** `node apps/ios/scripts/ios.mjs signing` generates the project and reads the build settings of both targets in Debug and Release, and the files `apps/ios/Pi/Pi.entitlements` and `apps/ios/Pi/PiRelease.entitlements`
- **THEN** target `Pi` has `DEVELOPMENT_TEAM` `FN5YR78T7X`, `CODE_SIGN_STYLE` `Automatic` and `PRODUCT_BUNDLE_IDENTIFIER` `me.kirsteins.pi` in both configurations
- **AND** target `Pi` has `CODE_SIGN_ENTITLEMENTS` `Pi/Pi.entitlements` in Debug and `Pi/PiRelease.entitlements` in Release
- **AND** `Pi.entitlements` holds exactly one key, `com.apple.developer.devicecheck.appattest-environment`, with the value `development`, and `PiRelease.entitlements` holds exactly that key with the value `production`
- **AND** target `PiUITests` has an empty `DEVELOPMENT_TEAM` in both configurations
- **AND** the command exits 0, and it exits 1 when any of these differs
- **Verified by:** `node apps/ios/scripts/ios.mjs signing`
