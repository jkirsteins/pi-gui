## ADDED Requirements

### Requirement: The home screen label comes from the brand file

`generate` and `build` of `apps/ios/scripts/ios.mjs` SHALL write `apps/ios/generated/Brand.xcconfig` with `APP_DISPLAY_NAME = <appName>` from `branding/brand.json`. `project.yml` SHALL use that file for the Debug and Release configurations, and SHALL set `CFBundleDisplayName` to `$(APP_DISPLAY_NAME)` for `Pi` and to `$(APP_DISPLAY_NAME) Notifications` for `PiNotifications`. `build` SHALL fail unless the built app's `CFBundleDisplayName` is `appName`. The bundle id SHALL stay `me.kirsteins.pi`.

#### Scenario: The home screen label is the brand name

- **WHEN** the brand name test copies `project.yml`, `Pi`, `PiNotifications` and `PiUITests` to a temporary folder, calls `writeBrandConfig` for it, and runs `xcodegen generate` there
- **THEN** `generated/Brand.xcconfig` has exactly the line `APP_DISPLAY_NAME = <appName>` with `appName` read from `branding/brand.json`
- **AND** the generated `Pi/Info.plist` has `CFBundleDisplayName` `$(APP_DISPLAY_NAME)`, the `Pi` target's `PRODUCT_BUNDLE_IDENTIFIER` in `project.pbxproj` is still `me.kirsteins.pi`, and `PiNotifications/Info.plist` has `CFBundleDisplayName` `$(APP_DISPLAY_NAME) Notifications`
- **AND** in the generated `project.pbxproj`, the project's Debug and Release configurations have `Brand.xcconfig` as their base configuration
- **AND** the committed `apps/ios/Pi/Info.plist` and `apps/ios/PiNotifications/Info.plist` equal the generated ones
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/brand-name.test.mjs "the home screen label is the brand name"`

#### Scenario: The build refuses an app whose display name is not the brand name

- **WHEN** the brand name test calls `builtAppProblems(plistPath)`, exported from `ios.mjs` and used by `build` on the built `Pi.app/Info.plist`, on temporary plists written with `plutil`
- **THEN** a plist with bundle id `me.kirsteins.pi`, a camera usage text and `CFBundleDisplayName` equal to `appName` from `branding/brand.json` gives no problem
- **AND** a copy whose `CFBundleDisplayName` is `Pi`, a copy without `CFBundleDisplayName`, and a copy whose value is the literal `$(APP_DISPLAY_NAME)` each give exactly one problem that names `CFBundleDisplayName`
- **AND** the existing bundle id and camera text problems still show for copies that break them
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/brand-name.test.mjs "the build refuses an app whose display name is not the brand name"`

### Requirement: The privacy manifest declares the relay's per-pairing identifier

`apps/ios/Pi/PrivacyInfo.xcprivacy` SHALL declare, in `NSPrivacyCollectedDataTypes`, exactly one entry: `NSPrivacyCollectedDataTypeDeviceID`, not linked, not used for tracking, for the one purpose `NSPrivacyCollectedDataTypePurposeAppFunctionality`, matching the App Privacy answers in the README. `NSPrivacyTracking` SHALL stay false and the required-reason API entries SHALL stay. `check-privacy-manifest.mjs` SHALL fail unless this holds.

#### Scenario: The privacy manifest declares the install identifier for app functionality only

- **WHEN** the privacy manifest test runs `check-privacy-manifest.mjs` on the real manifest and on temporary copies
- **THEN** the real manifest passes, and its output names `DeviceID`
- **AND** the check fails, naming the difference, for a copy with no collected data type, a copy whose entry is linked, a copy whose entry is used for tracking, a copy with a second purpose `NSPrivacyCollectedDataTypePurposeAnalytics`, a copy with a second data type, and a copy with `NSPrivacyTracking` true
- **AND** the existing case of the reason given as a string, not an array, still fails
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/check-privacy-manifest.test.mjs "the privacy manifest declares the install identifier for app functionality only" && node apps/ios/scripts/check-privacy-manifest.mjs`

### Requirement: The demo looks like real work and names no other product

The demo's projects, thread titles, transcript texts and models SHALL not contain "pi-gui" or "claude", and its history entries SHALL use the exchanges of design Decision 11 instead of numbered filler, so screenshots and App Review show realistic work and no other product's name. The demo project that was `pi-gui` SHALL be `my-app` with id `demo-app`, and the demo models SHALL be `demo:large` (default) and `demo:fast`.

#### Scenario: The demo has generic names, realistic history and no other product's name

- **WHEN** the cargo test starts the demo and reads its view and its New thread options: every project, every thread summary and its model, the transcript of every demo thread, and every model choice
- **THEN** the projects are `my-app` with id `demo-app` and `website` with id `demo-website`
- **AND** the model choices are provider `demo` with models `large` (label "Large model", the default) and `fast` (label "Fast model")
- **AND** no project name, thread title, transcript text, model id or model label contains "pi-gui" or "claude" (any case)
- **AND** no transcript text matches `^(Question|Answer|Ran step) [0-9]+$`, and the 44-entry history of `demo-1` keeps 44 entries with the kinds user, assistant and tool by index modulo 3, its entry 0 being "Run the tests for the settings screen."
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core demo demo_names_no_other_product`
