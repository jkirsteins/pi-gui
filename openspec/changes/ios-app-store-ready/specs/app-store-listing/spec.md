## ADDED Requirements

### Requirement: The App Store text fits App Store Connect's limits

The brand file SHALL hold the English (U.S.) App Store text: subtitle, description, keywords, promotional text, copyright, primary category `DEVELOPER_TOOLS` and App Review notes that explain demo mode. After `{appName}` and `{publisher}` are filled, the name and the subtitle SHALL be at most 30 characters, the promotional text at most 170, the description at most 4000, the keywords joined with commas at most 100, and the review notes at most 4000. No text SHALL contain "pi-gui".

#### Scenario: The store text fits the limits and names no other product

- **WHEN** the store test loads `branding/brand.json` with `loadBrand` and renders the store text with the renderer the upload uses
- **THEN** every field of the `store` object of design Decision 1 is present and non-empty, and `primaryCategory` is `DEVELOPER_TOOLS` and `locale` is `en-US`
- **AND** the filled name and subtitle have at most 30 characters, the promotional text at most 170, the description at most 4000, the review notes at most 4000, and the keywords joined with "," at most 100, and no keyword is empty or holds a comma
- **AND** the review notes contain "Try demo"
- **AND** no rendered text contains "pi-gui" (any case), `{` or `}`
- **AND** `loadBrand` throws, naming the field, for a copy whose subtitle has 31 characters, a copy without `supportEmail`, and a copy whose description has the placeholder `{unknown}`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/store.test.mjs "the store text fits the App Store limits and names no other product"`

### Requirement: A script makes the App Store screenshots from demo mode

`node apps/ios/scripts/ios.mjs screenshots` SHALL run only `PiUITests/StoreScreenshotTests/testCaptureStoreScreens` in demo mode on one reused simulator per display type of design Decision 5, and write JPEG files to `target/store-screenshots/<display type>/`. It SHALL exit 1 unless every file has the expected name, the exact size of its display type and no alpha channel. `prune-simulators` SHALL also delete these simulators of removed worktrees.

#### Scenario: A screenshot with a wrong name, size or alpha channel is a problem

- **WHEN** the store test calls `screenshotProblems(folder, displayType)` on temporary folders of JPEG and PNG files made with `sips`
- **THEN** it returns no problem for a folder of `APP_IPHONE_61` with exactly `01-threads.jpg`, `02-streaming.jpg`, `03-approval.jpg` and `04-reply.jpg`, each 1206 x 2622 without alpha, and for a folder of `APP_IPAD_PRO_3GEN_129` with exactly `01-approval.jpg`, `02-streaming.jpg` and `03-reply.jpg`, each 2064 x 2752 without alpha
- **AND** it returns one problem naming the file for a 1179 x 2556 file in `APP_IPHONE_67` (which needs 1320 x 2868), one for a PNG with alpha, one naming a missing `04-reply.jpg`, and one naming an extra `05-extra.jpg`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/store.test.mjs "a screenshot with a wrong name, size or alpha channel is a problem"`

#### Scenario: Prune also deletes the screenshot simulators of removed worktrees

- **WHEN** the iOS script test runs `prune-simulators` with a fake `simctl` that lists `pi-ios-shots iPhone 18 Pro Max <existing folder>`, `pi-ios-shots iPad Pro 13-inch (M5) <existing folder>/missing`, `pi-ios-test <existing folder>/missing` and `iPhone 17`
- **THEN** it deletes exactly the iPad screenshot simulator of the missing folder and the test simulator of the missing folder, and keeps the screenshot simulator of the existing folder and `iPhone 17`
- **AND** it exits 0
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/ios.test.mjs "prune also deletes the screenshot simulators of removed worktrees"`

#### Scenario: The screenshot command reuses its three simulators and runs only the store test

- **WHEN** the iOS script test runs `ios.mjs screenshots --no-build` twice with a fake `simctl`, `xcodebuild` and `sips` (the same fakes as the existing simulator reuse test), where the fake `xcodebuild` writes the expected PNG names into `PI_SCREENSHOT_DIR` and the fake `sips` reports the expected sizes and no alpha
- **THEN** the first run creates exactly three simulators, named `pi-ios-shots <device type name> <worktree path>` with the device types `iPhone-18-Pro-Max`, `iPhone-18-Pro` and `iPad-Pro-13-inch-M5-12GB`, and the second run creates none and uses the same three UDIDs
- **AND** every `xcodebuild` call of both runs is `test-without-building` with exactly `-only-testing:PiUITests/StoreScreenshotTests/testCaptureStoreScreens`, one per simulator per run
- **AND** before each `xcodebuild` call the command set light appearance and the status bar override on that simulator
- **AND** both runs exit 0
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/ios.test.mjs "the screenshot command reuses its three simulators and runs only the store test"`

#### Scenario: The script writes the screenshots of every display type from demo mode

- **WHEN** `node apps/ios/scripts/ios.mjs screenshots` runs in the worktree
- **THEN** `target/store-screenshots/APP_IPHONE_67` holds `01-threads.jpg`, `02-streaming.jpg`, `03-approval.jpg` and `04-reply.jpg` at 1320 x 2868, `APP_IPHONE_61` the same names at 1206 x 2622, and `APP_IPAD_PRO_3GEN_129` `01-approval.jpg`, `02-streaming.jpg` and `03-reply.jpg` at 2064 x 2752, none with alpha
- **AND** it prints one `ok:` line per display type and exits 0
- **Verified by:** `node apps/ios/scripts/ios.mjs screenshots`

### Requirement: The store script never submits

Every request of `store.mjs` SHALL go through `storeRequest`, which SHALL throw before any network call for a method other than `GET` on a review submission, review submission item, version submission, release request or phased release path.

#### Scenario: The store script refuses every submission endpoint before any request

- **WHEN** the store test calls `storeRequest` with a fake `fetch` that records its calls, for `POST /v1/reviewSubmissions`, `POST /v1/reviewSubmissionItems`, `PATCH /v1/reviewSubmissions/x`, `POST /v1/appStoreVersionSubmissions`, `POST /v1/appStoreVersionReleaseRequests` and `POST /v1/appStoreVersionPhasedReleases`
- **THEN** each call throws an error that says the script never submits, and the fake `fetch` was never called
- **AND** `GET /v1/reviewSubmissions?filter[app]=6848133447` reaches the fake `fetch`
- **AND** in the source of `apps/ios/scripts/store.mjs` and `apps/ios/scripts/asc.mjs`, the words `reviewSubmission`, `appStoreVersionSubmission`, `appStoreVersionReleaseRequest` and `appStoreVersionPhasedRelease` appear only inside the refusal pattern
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/store.test.mjs "the store script refuses every submission endpoint before any request"`

### Requirement: The upload sets the listing on the iOS version

`node apps/ios/scripts/store.mjs upload` SHALL make the App Store Connect iOS version for `MARKETING_VERSION` match the brand file and the fixed values of design Decisions 4 and 6, with the screenshots of `target/store-screenshots` and the newest App Store eligible build of the current app code. It SHALL write only fields that differ and SHALL touch no macOS version.

#### Scenario: The upload plan sets every listing field from the brand file and only on the iOS version

- **WHEN** the store test calls `planUpload(brand, state, contact, screenshots)` with the brand file, a fixture state shaped like the spike's reading (an iOS and a macOS version 1.0, every listing field null, no category, no age rating answers, no price, no availability, no screenshots, no build, a candidate App Store eligible build), a fixture contact and local screenshot lists for the three display types
- **THEN** the plan sets the app info localization's `name`, `subtitle` and `privacyPolicyUrl`, the iOS version localization's `description`, `keywords`, `promotionalText` and `supportUrl`, the iOS version's `copyright` and `releaseType` `MANUAL`, the primary category `DEVELOPER_TOOLS`, `contentRightsDeclaration` `DOES_NOT_USE_THIRD_PARTY_CONTENT`, every age rating answer to `NONE` or false with the overrides `NONE`, a free USA price, availability without `CHN` and in new territories, the review detail's notes, `demoAccountRequired` false and the contact, the screenshots of each display type in name order, and the candidate build on the iOS version, each with the filled brand text
- **AND** no request names the macOS version or its localization, and no request is to a submission path
- **AND** for a fixture state that already matches all of this, the plan is empty
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/store.test.mjs "the upload plan sets every listing field from the brand file and only on the iOS version"`

### Requirement: A read-only check confirms the version is ready to submit and not submitted

`node apps/ios/scripts/store.mjs status` SHALL read App Store Connect with `GET` requests only and SHALL exit 0 only when nothing the API can read is missing for the iOS version and it is not submitted. It SHALL name every problem, print no contact value and no key material, and always say that the App Privacy answers are not readable through the API and must be entered by hand.

#### Scenario: The status names every missing item and a submitted version

- **WHEN** the store test calls `statusProblems(brand, state, screenshotNames)` with a fixture state where everything matches, and then with copies that each break one thing
- **THEN** the matching state gives no problem
- **AND** each of these gives exactly one problem that names it: a subtitle that differs from the brand file, an empty support URL, no primary category, one age rating answer null, no price, an empty contact phone (the problem does not contain the fixture's contact values), no `APP_IPAD_PRO_3GEN_129` screenshot, a screenshot whose state is `FAILED`, no build, a build of `INTERNAL_ONLY` audience, `appStoreState` `WAITING_FOR_REVIEW`, and an iOS review submission with state `WAITING_FOR_REVIEW`, and a `DEU` territory whose content statuses are `TRADER_STATUS_NOT_PROVIDED`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/store.test.mjs "the status names every missing item and a submitted version"`

#### Scenario: App Store Connect has everything the API can read, and the version is not submitted

- **WHEN** after the upload, `node apps/ios/scripts/store.mjs status` reads App Store Connect (read only, network and the key in `~/.appstoreconnect/private_keys` needed) for app `6848133447`
- **THEN** the iOS version 1.0's text, URLs, copyright, category, age rating, content rights, price, availability (every territory but `CHN` available, with no trader, ICP or cannot-sell status), review notes and contact match the brand file and the fixed values, each display type of the screenshot script has its expected screenshots in state `COMPLETE`, and the attached build is the newest `VALID`, `APP_STORE_ELIGIBLE` build of the Xcode Cloud workflow whose commit has no change to `HEAD` in the app paths
- **AND** the version's `appStoreState` is `PREPARE_FOR_SUBMISSION` and no iOS review submission is submitted
- **AND** it prints `ok: version 1.0 is ready to submit`, the build number and its download and install sizes, and the App Privacy reminder, and exits 0
- **Verified by:** `node apps/ios/scripts/store.mjs status`

### Requirement: The release docs cover the App Store release, App Privacy, export compliance and size

`apps/ios/README.md` SHALL have a level-2 section "App Store release" with the commands, the statement that the user submits by hand, the by-hand steps, a level-3 "App Privacy" with the answers and the reasoning, a level-3 "Export compliance", and a level-3 "App size" with the measured size of the attached build.

#### Scenario: The readme describes the App Store release

- **WHEN** the release docs test reads `apps/ios/README.md`
- **THEN** it has a level-2 section "App Store release" that names `ios.mjs screenshots`, `store.mjs upload`, `store.mjs status`, `branding/brand.json`, `review-contact.json` and the sentence "The user submits the version for review by hand in App Store Connect"
- **AND** that section has a level-3 "App Privacy" that names `Device ID`, `App Functionality`, `Not linked`, `No tracking` and `Enter them by hand`
- **AND** a level-3 "Export compliance" that names `ITSAppUsesNonExemptEncryption`, `false` and `76f822d9-7101-4c1a-a5a8-ca120617619a`
- **AND** a level-3 "App size" whose table has a date in the form `YYYY-MM-DD`, a build number, and download and install sizes in MB, and that names `TASK-360.51`
- **AND** the "Mermaid cost" section names `TASK-360.51` and not `TASK-360.14`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/release-docs.test.mjs "the readme describes the App Store release"`
