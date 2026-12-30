## ADDED Requirements

### Requirement: The app is development-signed for team FN5YR78T7X with the App Attest entitlement

The `Pi` target SHALL use automatic signing with team `FN5YR78T7X`, bundle id `me.kirsteins.pi` and an entitlements file that holds only `com.apple.developer.devicecheck.appattest-environment` set to `development`. The `PiUITests` target SHALL have no team, so no build registers another App ID. Simulator builds SHALL stay signed to run locally with no team.

#### Scenario: Only the app target signs with the team and the App Attest entitlement

- **WHEN** `node apps/ios/scripts/ios.mjs signing` generates the project and reads the build settings of both targets in Debug and Release, and the file `apps/ios/Pi/Pi.entitlements`
- **THEN** target `Pi` has `DEVELOPMENT_TEAM` `FN5YR78T7X`, `CODE_SIGN_STYLE` `Automatic`, `CODE_SIGN_ENTITLEMENTS` `Pi/Pi.entitlements` and `PRODUCT_BUNDLE_IDENTIFIER` `me.kirsteins.pi` in both configurations
- **AND** the entitlements file holds exactly one key, `com.apple.developer.devicecheck.appattest-environment`, with the value `development`
- **AND** target `PiUITests` has an empty `DEVELOPMENT_TEAM` in both configurations
- **AND** the command exits 0, and it exits 1 when any of these differs
- **Verified by:** `node apps/ios/scripts/ios.mjs signing`
