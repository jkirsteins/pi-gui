## Context

Backlog task TASK-360.14 (epic TASK-360). The iOS companion app "PadPi" ships to internal TestFlight testers from Xcode Cloud (TASK-360.10). This change makes the App Store version 1.0 ready to submit. The user submits it and handles App Review by hand.

Decisions from the user, binding (2026-12-23):

1. Name "PadPi", the existing App Store Connect record (app id `6848133447`, bundle id `me.kirsteins.pi`). Home screen label "PadPi". The current icon is final.
2. All user-facing brand text comes from one place, so a rename touches only that place. Non-user-facing names (hosts, paths, folders, scripts, ids) are generic and carry no app or brand name.
3. English (U.S.) store text only, drafted here (Decision 4). No mention of upstream pi-gui.
4. Privacy and support pages on a generic host under `kirsteins.me`, on the user's Cloudflare account, deployed through the Cloudflare MCP tools. Not on pi-gui.com or `apps/website`.
5. App Privacy answers derived from the code (Decision 7).
6. Export compliance is settled: `ITSAppUsesNonExemptEncryption` false. Document it; do not reopen it.
7. The task ends when the version is ready to submit. Never submit for review, not even behind an approval card.
8. The desktop's Phone access section links to the App Store listing.
9. No Rust core size tuning (TASK-360.51). Record the measured app size.
10. Screenshots come from an automated script in demo mode, for iPhone and iPad.

Epic test rules: no end-to-end tests; focused cargo, desktop unit, Workers-runtime and node script tests; the simulator only with one focused UI test per scenario on a reused simulator; never a full suite locally. Read-only App Store Connect checks and HTTPS checks of the deployed pages are checks here because they are the deliverable. They need the network and the user's App Store Connect key, and they pass only after the build stage has uploaded and deployed.

## Spike results (read only, 2026-12-23)

All App Store Connect reads used the key `3VV9UBJX9L` from `~/.appstoreconnect/private_keys`. Nothing was written to App Store Connect or Cloudflare.

**Xcode Cloud workflow** (`13315CBD-54EA-4612-9EC8-2FF66DF0D090`, "TestFlight"): one action, `ARCHIVE`, scheme `Pi`, `buildDistributionAudience` `INTERNAL_ONLY`. All 32 builds of the app have `buildAudienceType` `INTERNAL_ONLY` (newest: build 65, `VALID`, `usesNonExemptEncryption` false). The API's `BuildAudienceType` has two values, `INTERNAL_ONLY` and `APP_STORE_ELIGIBLE`. An internal-only build cannot be chosen for an App Store version. So the archive action must change to `APP_STORE_ELIGIBLE` ("TestFlight and App Store" in Xcode), and a new build must be made. `PATCH /v1/ciWorkflows/{id}` accepts `actions`, the workflow has `isLockedForEditing` false (read 2026-12-23), and the same key already writes to App Store Connect (it starts Xcode Cloud runs with `POST /v1/ciBuildRuns` and filed the encryption declaration), so an agent changes it through the API. Only a write can show that the server takes it; the one fallback, if it answers with an error, is the user's Xcode setting: Product > Xcode Cloud > Manage Workflows > "TestFlight" > Archive - iOS > Deployment Preparation "TestFlight and App Store". An App Store eligible build still goes to internal testers, so dogfooding keeps working.

**App record state.** `apps/6848133447`: name "PadPi", primary locale `en-US`, `contentRightsDeclaration` null. iOS version 1.0 `f2acfa54-be76-4145-811a-79c90bfcc3a3`, `PREPARE_FOR_SUBMISSION`, `releaseType` `AFTER_APPROVAL`, copyright null, no build, no review detail. Its en-US localization has every field null. App info `e8237459-856d-4340-951f-23b2f229b646`: subtitle and privacy policy URL null, no primary category, every age rating answer null. No price (the price schedule has no manual prices) and no availability (`appAvailabilityV2` 404). No review submission exists. The record also has a macOS version 1.0 (`55da10ba-...`, for TASK-360.30). Name, subtitle, category, age rating, price, availability and the privacy URL are app-wide and shared with it. Everything else is per version; the scripts touch only the iOS version.

**What the public API can set** (OpenAPI spec 4.6.1 from Apple):

| Item | Endpoint | Settable |
| --- | --- | --- |
| Name, subtitle, privacy policy URL | `appInfoLocalizations` | yes |
| Description, keywords, promotional text, support URL | `appStoreVersionLocalizations` | yes |
| Copyright, release type | `appStoreVersions` | yes |
| Attach a build | `appStoreVersions/{id}/relationships/build` | yes |
| Screenshots | `appScreenshotSets`, `appScreenshots` (reserve, upload parts, commit with MD5) | yes |
| Review notes, contact, demo account | `appStoreReviewDetails` | yes |
| Age rating | `ageRatingDeclarations` | yes |
| Category | `appInfos` relationships `primaryCategory` | yes |
| Content rights | `apps` attribute `contentRightsDeclaration` | yes |
| Price | `appPriceSchedules` with `appPricePoints` | yes |
| Availability | `v2/appAvailabilities` with `territoryAvailabilities` | yes |
| App size | `builds/{id}?include=buildBundles`, then `buildBundles/{id}/buildBundleFileSizes` | read |
| App Privacy (data usage) | none: no path or schema mentions privacy or data usage; `apps/{id}/dataUsages` answers "relationship does not exist" | no |

So the user enters the App Privacy answers by hand, from the list in Decision 7. The status check cannot read them and says so.

**Screenshot sizes** (Apple's "Screenshot specifications" page, read 2026-12-23). Required: at least one screenshot for "iPhone with Dynamic Island (medium display)", and, for an app that runs on iPad, at least one for the iPad 13-inch display. App Store Connect scales the largest screenshots down for smaller sizes. Images must have no alpha channel.

| Display | Size used | Simulator | API display type |
| --- | --- | --- | --- |
| iPhone 6.9" (Dynamic Island, large) | 1320 x 2868 | iPhone 18 Pro Max | `APP_IPHONE_67` |
| iPhone 6.3" (Dynamic Island, medium; required) | 1206 x 2622 | iPhone 18 Pro | `APP_IPHONE_61` |
| iPad 13" (required for iPad apps) | 2064 x 2752 | iPad Pro 13-inch (M5) | `APP_IPAD_PRO_3GEN_129` |

The API's display type enum has no 6.9" or 6.3" names. The mapping in the table was checked on 2026-12-23, read only:

- The user's released apps on this account (all 9 apps, newest three iOS versions each, every screenshot in state `COMPLETE`): `APP_IPHONE_67` holds 1320 x 2868 screenshots (Webometer 1.0.5 and 1.0.4, Very Good Workouts 1.0.3, all `READY_FOR_SALE`), and `APP_IPAD_PRO_3GEN_129` holds 2064 x 2752 screenshots (Webometer 1.0.5 and 1.0.4) as well as 2048 x 2732 (Wordlike 1.2.1). No app on the account has an `APP_IPHONE_61` set.
- For 1206 x 2622: fastlane's `deliver` (`deliver/lib/deliver/app_screenshot.rb` on its `master` branch, read 2026-12-23), which uploads through this API and picks the display type by pixel size, lists 1206 x 2622 under `APP_IPHONE_61`, 1320 x 2868 under `APP_IPHONE_67` and 2064 x 2752 under `APP_IPAD_PRO_3GEN_129`.
- Webometer 1.0.5 (created 2026-03-29) was released with only an `APP_IPHONE_67` and an `APP_IPAD_PRO_3GEN_129` set, so the 6.9" and iPad 13" sets are accepted on this account. The 6.3" set is added because Apple's page now names the medium display as the required iPhone size.

A simulator screenshot (`simctl io screenshot`, iPhone 18 Pro) is 1206 x 2622 PNG with alpha. `sips -s format jpeg` keeps the size and drops alpha. The existing `ScreenshotTests` reaches demo screens on the phone; on iPad its walk taps a Back button that the side-by-side layout does not have, so the store capture is a new test (Decision 5).

Device types, read 2026-12-23 with `simctl list devicetypes` and `simctl list runtimes`: `iPhone-18-Pro-Max`, `iPhone-18-Pro` and `iPad-Pro-13-inch-M5-12GB` are installed, and the newest runtime, iOS 27.0, supports all three (iOS 26.3 supports only the iPad), so `screenshots` uses the newest runtime as `test` does.

Capture spike: a throwaway UI test, built from a clean copy of `HEAD` in `/tmp`, ran on the existing iPhone 18 Pro Max and iPad Pro 13-inch (M5) simulators (iOS 27.0) with light appearance and the status bar override of Decision 5. It passed on both (69 s and 28 s) and wrote PNGs of exactly 1320 x 2868 and 2064 x 2752. The demo reaches the screens worth showing: the thread list with projects, stage badges and marks; a streaming reply with the Stop button; the design approval card; a finished reply with a heading, a task list, a table and code. On iPad the list and the open thread show side by side. The spike also showed what is not store-worthy (Decision 11): the demo project is called "pi-gui"; the opened threads show filler entries "Question 33", "Answer 34", "Ran step 35" above the real reply; the composer chip shows the model id `claude-bridge:claude-opus-5-5`; and the chart in `demo-3` shows its loading placeholder for a few seconds by design. App Review sees the same demo, and filler text there reads as placeholder content.

**Icon.** `AppIcon.png` is 1024 x 1024 RGB with no alpha, as App Store Connect requires. Xcode Cloud builds with it already pass processing.

**Cloudflare** (read through the MCP tools, account `e08854b608c81069e8da874f82c81e14`). The zone `kirsteins.me` has no record for `apps.kirsteins.me`. The relay Worker `pi-relay` has its custom domain `pi-relay.kirsteins.me` (attached earlier by an agent through `PUT /accounts/{id}/workers/domains`), logs off and traces off. The API has `POST .../workers/scripts/{name}/assets-upload-session`, `POST .../workers/assets/upload`, `PUT .../workers/scripts/{name}` and `PUT .../workers/domains`, so an agent can deploy a static site with a custom domain without the user. The relay's certificate is from Google Trust Services although the zone's CAA record names only Let's Encrypt; Cloudflare handles that for its own certificates, so a new custom domain gets a certificate the same way.

**App size** (build 65, from `buildBundleFileSizes`): 12.0 MB download and 26.9 MB installed on a modern iPad; 26.2 MB for the universal build. Far below the 200 MB cellular limit, so no size tuning.

## Goals / Non-Goals

**Goals:** the six acceptance criteria of TASK-360.14 as reworded by the user: brand, icon and store text kept in the repository (#1), automated screenshots (#2), live pages on `apps.kirsteins.me` and matching App Privacy answers (#3), documented export compliance (#4), everything uploaded and ready to submit with review notes about demo mode (#5), and the desktop link (#6).

**Non-Goals:**

- Submitting for review, answering App Review, releasing. The user does these by hand.
- Size tuning of the Rust core (TASK-360.51).
- Languages other than English (U.S.).
- Renaming the Xcode targets, scheme, folders or bundle id (`Pi`, `PiNotifications`, `me.kirsteins.pi`). The Xcode Cloud workflow names the scheme `Pi`, and the bundle id is fixed. These names were made before the branding rule; renaming them is churn with risk and no user-facing gain.
- In-app strings that name the desktop app ("pi-gui Settings on your Mac", the camera usage text, the relay's generic notification title "pi-gui"). They name the desktop product, not this app. Making them swappable is a follow-up (proposed below), because it touches the Rust core, the Swift views and the relay.
- App previews (videos), a marketing URL, a secondary category.
- The macOS version on the same record (TASK-360.30).

## Decisions

### 1. The brand file

`branding/brand.json` is the one place for user-facing brand text. Its full content, word for word:

```json
{
  "appName": "PadPi",
  "publisher": "Janis Kirsteins",
  "supportEmail": "adorables.ambassade_0z@icloud.com",
  "appStoreUrl": "https://apps.apple.com/app/id6848133447",
  "privacyUrl": "https://apps.kirsteins.me/privacy",
  "supportUrl": "https://apps.kirsteins.me/support",
  "store": {
    "locale": "en-US",
    "subtitle": "Steer your Mac's coding agents",
    "promotionalText": "Answer your agents' questions, approve their designs and start new work from your iPhone or iPad while your Mac does the work. End-to-end encrypted. No account.",
    "description": [
      "{appName} puts the coding agents on your Mac in your pocket.",
      "",
      "Agents stop to ask a question, wait for you to approve a design, or finish while you are away from your desk. With {appName} you follow and steer them from your iPhone or iPad, and your Mac keeps doing the work.",
      "",
      "WHAT YOU CAN DO",
      "• See every thread by project, with its status, its stage and a mark when it needs you",
      "• Follow a reply as it streams, with formatted text, code and diagrams",
      "• Send a message, steer or queue while an agent runs, or stop it",
      "• Answer every card: questions, design and plan approvals, changes and merges",
      "• Start a new thread in any project, and attach photos and files",
      "• Get a notification when a thread needs you or finishes",
      "",
      "PRIVATE BY DESIGN",
      "Your phone talks to your Mac through a small relay. Everything between them is end-to-end encrypted, so the relay passes on data it cannot read. There is no account and no sign-up. You pair by scanning a code on your Mac, and your Mac can remove the phone at any time.",
      "",
      "YOUR MAC STAYS IN CHARGE",
      "{appName} keeps no work of its own. It shows what your Mac shows and sends what you type to your Mac, which checks every request. When your Mac is offline, {appName} shows the last view, marked as out of date.",
      "",
      "WHAT YOU NEED",
      "A Mac with the desktop app that {appName} pairs with, and Phone access turned on in its Settings. To look around first, tap Try demo on the first screen. The demo needs no Mac."
    ],
    "keywords": ["coding agent", "AI", "assistant", "remote", "Mac", "developer", "LLM", "approve", "prompt", "companion", "worktree", "notifications"],
    "copyright": "2026 {publisher}",
    "primaryCategory": "DEVELOPER_TOOLS",
    "reviewNotes": [
      "{appName} is a companion app for a desktop app on the Mac that runs coding agents. After pairing with that Mac by scanning a QR code, it follows and steers the agent threads on the Mac.",
      "",
      "You do not need a Mac to review the app. It has a built-in demo mode that needs no Mac, no account and no network:",
      "1. Open the app. The first screen is the pairing screen.",
      "2. Tap \"Try demo\".",
      "3. The thread list shows sample projects and threads. Tap a thread to open it. One thread streams a reply, one waits for a design approval that you can answer, and others show finished work. You can send messages, steer, stop, answer the cards and start a new thread. In the demo, nothing leaves the device.",
      "",
      "The app has no account, no sign-in and no in-app purchases. It uses the camera only to scan the pairing code and to take photos to attach to a thread. It asks for notification permission only after it is paired with a Mac, so the demo never asks."
    ]
  }
}
```

Rules:

- `{appName}` and `{publisher}` in any text are replaced by those fields. `fill(text, brand)` in `branding/brand.mjs` does it and throws on any other `{name}` placeholder left in the text. `loadBrand(file = <repo>/branding/brand.json)` reads and checks the file: every field above present, strings non-empty, `supportEmail` a valid address. Every consumer takes an optional brand file path, so tests can pass another one.
- `description` and `reviewNotes` are arrays of lines, joined with `\n`. `keywords` is joined with `,` (no space), as App Store Connect expects.
- URLs, the store id and the category are not brand text, but they live here so the listing has one source.
- Limits, checked by a test: name at most 30 characters, subtitle at most 30, promotional text at most 170, description at most 4000, keywords at most 100 after joining, review notes at most 4000, all after `fill`. Today: subtitle 30, promotional text 160, keywords 98.
- No text in the file contains "pi-gui" (any case).

The single-place test (`scripts/brand.test.mjs`, "the app name appears only in the brand file") lists the files tracked by git (`git ls-files`), skips `branding/brand.json`, everything under `openspec/` and `backlog/`, and every `*.md` file (docs may name the app for people). It fails when any other file's content, or any tracked path, contains `appName` from the brand file, compared without case. So the Info.plists, project.yml, Swift, Rust, TypeScript, HTML templates and tests must read the name, never write it. Tests that need the name load the brand file.

The generic-names part of the same test fails when a tracked path or the content of a file under `branding/`, `apps/site/`, `apps/ios/scripts/store.mjs` or `apps/ios/scripts/asc.mjs` contains "pi-gui" (any case). New names: folder `branding`, folder `apps/site`, scripts `store.mjs` and `asc.mjs`, Worker `apps-site`, host `apps.kirsteins.me`, package name `site`, simulators `pi-ios-shots ...` (the `pi-ios-test` prefix family that already exists, Decision 5).

The rename test (`scripts/brand.test.mjs`, "a new name in the brand file reaches every surface") writes a copy of the brand file with `appName` "Zzrename" and `publisher` "Test Publisher" to a temporary folder and runs each consumer on it: the iOS brand xcconfig writer (Decision 2), the store text renderer used by the upload (Decision 6), and the site build (Decision 8). Each output contains "Zzrename" and none contains "PadPi". The desktop label is tested in its own unit test (Decision 9).

### 2. Home screen label

`writeBrandConfig(iosDir, brandFile?)`, exported from `apps/ios/scripts/ios.mjs`, writes `apps/ios/generated/Brand.xcconfig`:

```
APP_DISPLAY_NAME = PadPi
```

`apps/ios/generated` is git-ignored and rebuilt by `generate` and `build`, and Xcode Cloud runs `generate` after the clone, so the cloud build gets it too. `generateCore()` deletes `generated/` first, so `writeBrandConfig` runs after it, and `buildApp(projectDir, ...)` calls it for `projectDir` before `xcodegen generate` (the guardrails copy and any test that runs xcodegen on a copy must call it too).

`apps/ios/project.yml`:

- Top level: `configFiles: { Debug: generated/Brand.xcconfig, Release: generated/Brand.xcconfig }`.
- `Pi` `info.properties`: `CFBundleDisplayName: $(APP_DISPLAY_NAME)`.
- `PiNotifications` `info.properties`: `CFBundleDisplayName: $(APP_DISPLAY_NAME) Notifications` (was "Pi Notifications").

`ios.mjs build` also fails unless the built `Pi.app/Info.plist` has `CFBundleDisplayName` equal to `appName`. The three checks of the built plist (bundle id, camera text, display name) move into an exported `builtAppProblems(plistPath)` that returns one text per problem, so a unit test can feed it plists that break each one.

`testflight-status` and the store status check (Decision 6) treat `branding/brand.json` as app code: it joins the list of paths whose change since the built commit makes the build stale.

### 3. Icon and export compliance docs

The icon file stays. The README's sentence "The app icon is a placeholder ... TASK-360.14 is where the final icon is chosen" becomes: "The app icon is the desktop app's icon (`Pi/Assets.xcassets/AppIcon.appiconset/AppIcon.png`, 1024 x 1024, no alpha). The user approved it as the final icon on 2026-12-23. Replacing that file swaps it." Export compliance gets a paragraph in the new App Store section (Decision 12), and the table row in "TestFlight release" stays.

### 4. The App Store text

The text is in Decision 1, rendered here as the store shows it (with `{appName}` = PadPi, `{publisher}` = Janis Kirsteins):

- **Name:** PadPi
- **Subtitle (30):** Steer your Mac's coding agents
- **Promotional text (160):** Answer your agents' questions, approve their designs and start new work from your iPhone or iPad while your Mac does the work. End-to-end encrypted. No account.
- **Keywords (98):** `coding agent,AI,assistant,remote,Mac,developer,LLM,approve,prompt,companion,worktree,notifications`
- **Primary category:** Developer Tools. No secondary category.
- **Copyright:** 2026 Janis Kirsteins
- **Support URL:** https://apps.kirsteins.me/support
- **Privacy policy URL:** https://apps.kirsteins.me/privacy
- **Description:**

> PadPi puts the coding agents on your Mac in your pocket.
>
> Agents stop to ask a question, wait for you to approve a design, or finish while you are away from your desk. With PadPi you follow and steer them from your iPhone or iPad, and your Mac keeps doing the work.
>
> WHAT YOU CAN DO
> • See every thread by project, with its status, its stage and a mark when it needs you
> • Follow a reply as it streams, with formatted text, code and diagrams
> • Send a message, steer or queue while an agent runs, or stop it
> • Answer every card: questions, design and plan approvals, changes and merges
> • Start a new thread in any project, and attach photos and files
> • Get a notification when a thread needs you or finishes
>
> PRIVATE BY DESIGN
> Your phone talks to your Mac through a small relay. Everything between them is end-to-end encrypted, so the relay passes on data it cannot read. There is no account and no sign-up. You pair by scanning a code on your Mac, and your Mac can remove the phone at any time.
>
> YOUR MAC STAYS IN CHARGE
> PadPi keeps no work of its own. It shows what your Mac shows and sends what you type to your Mac, which checks every request. When your Mac is offline, PadPi shows the last view, marked as out of date.
>
> WHAT YOU NEED
> A Mac with the desktop app that PadPi pairs with, and Phone access turned on in its Settings. To look around first, tap Try demo on the first screen. The demo needs no Mac.

- **App Review notes:**

> PadPi is a companion app for a desktop app on the Mac that runs coding agents. After pairing with that Mac by scanning a QR code, it follows and steers the agent threads on the Mac.
>
> You do not need a Mac to review the app. It has a built-in demo mode that needs no Mac, no account and no network:
> 1. Open the app. The first screen is the pairing screen.
> 2. Tap "Try demo".
> 3. The thread list shows sample projects and threads. Tap a thread to open it. One thread streams a reply, one waits for a design approval that you can answer, and others show finished work. You can send messages, steer, stop, answer the cards and start a new thread. In the demo, nothing leaves the device.
>
> The app has no account, no sign-in and no in-app purchases. It uses the camera only to scan the pairing code and to take photos to attach to a thread. It asks for notification permission only after it is paired with a Mac, so the demo never asks.

The user accepted on 2026-12-23 that the text names the companion only as "the desktop app", the manual release type and the territories below.

Other version settings: age rating 4+ (every answer "none" or false, Decision 6), content rights "does not use third-party content", price free, available in every territory except China mainland (the user's choice; the user's other apps Wordlike and Webometer are available there, read 2026-12-23), available in new territories, release type manual (`MANUAL`: after approval the user releases by hand), no sign-in needed for review (`demoAccountRequired` false).

### 5. Screenshots

`node apps/ios/scripts/ios.mjs screenshots [--no-build]`:

1. Builds (unless `--no-build`), as `test` does.
2. For each row of the screenshot table (Spike results), in this order: iPhone 18 Pro Max, iPhone 18 Pro, iPad Pro 13-inch (M5):
   - Finds or creates the simulator named `pi-ios-shots <device type name> <worktree path>` on the newest iOS runtime, with the device type identifiers `com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro-Max`, `...iPhone-18-Pro` and `...iPad-Pro-13-inch-M5-12GB`, and boots it. It fails with a clear message when a device type is not installed. The simulator stays for the next run (reuse rule). `prune-simulators` also deletes `pi-ios-shots` simulators of worktrees that are gone: its name pattern becomes `^pi-ios-(?:test(?:@[0-9.]+)?|shots .+?) (\/.*)$`, matched against the worktree path at the end of the name. Device type names hold no `/`, so the path is the part from the first ` /`.
   - Sets light appearance (`simctl ui <udid> appearance light`) and the status bar (`simctl status_bar <udid> override --time 9:41 --dataNetwork wifi --wifiMode active --wifiBars 3 --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100`), resets the app as `test` does, and runs exactly one UI test, `PiUITests/StoreScreenshotTests/testCaptureStoreScreens`, with `PI_SCREENSHOT_DIR` set to a temporary folder.
   - Converts each PNG to JPEG (`sips -s format jpeg -s formatOptions 90`) into `target/store-screenshots/<display type>/<name>.jpg`, after deleting that folder.
3. Checks every written file with `screenshotProblems(folder, displayType)`, exported from `apps/ios/scripts/store.mjs`: the file names are exactly the expected list for that display type, every image has the exact portrait size of its display type and no alpha (read with `sips -g pixelWidth -g pixelHeight -g hasAlpha`). It exits 1 and names each problem, else prints one `ok:` line per display type.

`apps/ios/PiUITests/StoreScreenshotTests.swift`, `testCaptureStoreScreens`: skips without `PI_SCREENSHOT_DIR`; launches, taps "Try demo", waits for the banner "Demo" and the row `thread-demo-1-title`, and saves each screenshot 2 seconds after the element it waits for appears. It tells iPhone from iPad by the window width (under 700 points is iPhone). On iPhone:

- `01-threads.png`: the thread list.
- `02-streaming.png`: thread `demo-1` while its reply streams (wait for `stop`).
- `03-approval.png`: thread `demo-2` with its design approval card (wait for `card-heading`).
- `04-reply.png`: thread `demo-3`, a finished reply with markdown and the chart, after `image-file:/demo/slow-chart.png` has the value `loaded`.

Back to the list between threads with `tapBack()`. On iPad (side by side, no Back): `01-approval.png` (`demo-2` open next to the list), `02-streaming.png` (`demo-1`), `03-reply.png` (`demo-3`), opened by tapping the rows in the list. The keyboard stays closed in every screenshot.

The existing `ScreenshotTests` stays as it is; it is a layout aid, not the store capture.

### 6. Upload and status

`apps/ios/scripts/asc.mjs` takes the App Store Connect helpers out of `ios.mjs` (`ascRequest`, `ascGet`, `ascAll`, the key constants), unchanged, and both scripts import them. `ascRequest` gets an injectable `fetch` for tests.

`apps/ios/scripts/store.mjs` has two commands and exports pure functions for the tests.

**Never submit.** Every request from `store.mjs` goes through `storeRequest(method, path, body)`. It throws before any network call when the method is not `GET` and the path (without query) matches `/reviewSubmission|reviewSubmissionItem|appStoreVersionSubmission|appStoreVersionReleaseRequest|appStoreVersionPhasedRelease/`. The source of `store.mjs` and `asc.mjs` contains those words only in that one pattern. Nothing in the repository calls a review submission endpoint.

**`node apps/ios/scripts/store.mjs upload`:**

1. `readState()` reads (GET only) everything below into one plain object: app, app info and its en-US localization, iOS version for `MARKETING_VERSION` from `project.yml` (platform `IOS`) and its en-US localization, review detail, age rating, category, price schedule, availability, screenshot sets and their screenshots, and the candidate build (below).
2. `planUpload(brand, state, contact, screenshots)` (pure) returns the list of requests that make the state match: only fields that differ, so a second run plans nothing. It sets:
   - app info localization: `name` = `appName`, `subtitle`, `privacyPolicyUrl` = `privacyUrl`;
   - version localization: `description`, `keywords`, `promotionalText`, `supportUrl`, all filled;
   - version: `copyright` filled, `releaseType` `MANUAL`;
   - app info `primaryCategory` = `DEVELOPER_TOOLS`;
   - app `contentRightsDeclaration` = `DOES_NOT_USE_THIRD_PARTY_CONTENT`;
   - age rating: every string answer `NONE`, every boolean answer false, `kidsAgeBand` null, `ageRatingOverride` and `ageRatingOverrideV2` `NONE`, `koreaAgeRatingOverride` `NONE`;
   - price: when there is no manual price, a price schedule with base territory `USA` and the app's USA price point whose `customerPrice` is `0.0`;
   - availability: when there is none, `availableInNewTerritories` true and every territory from `/v1/territories` available except `CHN`;
   - review detail: `notes` filled, `demoAccountRequired` false, contact from the contact file;
   - screenshots: per display type of Decision 5, when the set's screenshots differ from the local files (by file name and MD5 `sourceFileChecksum`), delete the set's screenshots and upload the local ones in name order (reserve, upload parts, commit with `uploaded: true` and the checksum, then wait until each `assetDeliveryState.state` is `COMPLETE`);
   - build: attach the candidate build when the version has another or none.
   Every request names the iOS version, its localization, the app, the app info or a screenshot set of the iOS localization, never the macOS version.
3. Runs the plan, prints one line per request (method and path, no body), then runs `status`.

The contact file is `~/.appstoreconnect/review-contact.json` (outside the repository, mode 600): `{"firstName": ..., "lastName": ..., "phone": ..., "email": ...}`. Decided by the user on 2026-12-23: the implementer fills it once, read only, from the App Store Connect API: the `appStoreReviewDetail` of the latest App Store version of the user's app "Wordlike" on the same account (find the app by name with `GET /v1/apps?filter[name]=Wordlike`, then its newest version by `createdDate`). If Wordlike is not on the account or that review detail has no complete contact, no file is written, and `status` names the missing contact as the one missing item. The contact values are never printed: not in logs, the transcript, docs or the pull request. Nobody asks the user to type them. Without the file the plan leaves the contact alone and says so. Checked read only on 2026-12-23 (no value printed): `GET /v1/apps?filter[name]=Wordlike` finds exactly one app; its newest App Store version by `createdDate` is iOS 1.2.1, `READY_FOR_SALE`, of 22 versions; that version's `appStoreReviewDetail` answers 200 with `contactFirstName`, `contactLastName`, `contactPhone` and `contactEmail` all non-empty. So the copy will work and the fallback is not expected.

The candidate build is the build of the newest `SUCCEEDED` run of the Xcode Cloud workflow whose source commit has no change to `HEAD` in `apps/ios/Pi`, `apps/ios/PiNotifications`, `apps/ios/project.yml`, `branding/brand.json`, `crates/pi-remote-core` and `crates/pi-remote-protocol`, with `processingState` `VALID`, `buildAudienceType` `APP_STORE_ELIGIBLE` and `usesNonExemptEncryption` false. Without one, `upload` uploads everything else and the status reports the missing build.

**`node apps/ios/scripts/store.mjs status`** (read only): `readState()`, then `statusProblems(brand, state, screenshotNames)` (pure) returns one text per problem. It exits 0 and prints `ok: version 1.0 is ready to submit` plus the attached build number and its download and install sizes, or exits 1 with every problem. Problems:

- any field of the upload plan differs from the brand file or the fixed values above (after `fill`), or a field App Store Connect requires is empty;
- the review detail has an empty contact field (values not printed);
- a display type of Decision 5 has no screenshot, a screenshot whose state is not `COMPLETE`, or file names that are not the expected list;
- no build is attached, or the attached build is not the candidate build;
- a territory other than `CHN` is not available, or has a content status that starts with `TRADER_STATUS`, `ICP_`, `CANNOT_SELL` or `MISSING_` (for example `TRADER_STATUS_NOT_PROVIDED`, which the API reports when the EU trader status is not set);
- the iOS version's `appStoreState` is not `PREPARE_FOR_SUBMISSION`, or an iOS review submission exists whose state is not `READY_FOR_REVIEW` or whose `submittedDate` is set ("the version is submitted").

It always prints one more line: "App Privacy answers are not readable through the API. Enter them by hand from apps/ios/README.md, App Privacy." That part of criterion #5 is the user's by-hand step and no check covers it.

Unit tests (`apps/ios/scripts/store.test.mjs`) run the pure functions on fixture states, with no network.

### 7. App Privacy answers

What the app and its servers handle, from the code:

| Data | Where it goes | Kept by the publisher? |
| --- | --- | --- |
| Prompts, replies, transcripts, cards, photos and files | Sealed with Noise end to end between the phone and the user's own Mac (`crates/pi-remote-protocol`); the relay forwards opaque frames and reads none (`apps/relay/src/worker.ts`) | No. The publisher cannot read them. The user's Mac is the user's own software. |
| Pairing keys, desktop key, relay URL | Keychain on the phone | No (on device) |
| Preferences | `UserDefaults` key `pi.prefs` on the phone | No (on device) |
| Push device token | Sent end to end encrypted to the user's Mac (`PushRegistration`); the Mac sends it with each push request; the relay passes it to APNs and stores and logs nothing (`apps/relay/src/push.ts`, `apps/relay/README.md` "Push") | No: used only to serve that one request |
| Notification text | The relay sends fixed generic text; the details are sealed for the phone and opened by the notification extension on the phone | No |
| IP address, connection times | Seen by Cloudflare while it carries the connection. The Worker logs nothing, and Workers Logs and traces are off for `pi-relay` (read 2026-12-23) | No |
| App Attest record: random phone id (from the one-time pairing secret), App Attest key id, public key, assertion counter | Stored by the relay in the room's Durable Object while the phone is paired, to refuse other devices; deleted when the Mac revokes the phone | **Yes** |
| Camera | Scans the pairing code on the phone; photos are attachments (first row) | No |

Apple counts data as collected when it leaves the device in a way that lets the developer keep it longer than needed to serve the request. Only the App Attest record is kept. It identifies one install of the app on one device, links to no person or account, and is used only for security (App Functionality includes fraud prevention and security). So the answers are:

1. "Do you or your third-party partners collect data from this app?" **Yes.**
2. Data type: **Identifiers > Device ID**. No other type.
3. Purpose: **App Functionality** only.
4. Linked to the user's identity: **No.**
5. Used for tracking: **No.**

The privacy manifest `Pi/PrivacyInfo.xcprivacy` gets the same: `NSPrivacyCollectedDataTypes` holds one entry with `NSPrivacyCollectedDataType` `NSPrivacyCollectedDataTypeDeviceID`, `NSPrivacyCollectedDataTypeLinked` false, `NSPrivacyCollectedDataTypeTracking` false, and `NSPrivacyCollectedDataTypePurposes` `[NSPrivacyCollectedDataTypePurposeAppFunctionality]`. `NSPrivacyTracking` stays false. `check-privacy-manifest.mjs` also requires that entry, exactly.

The user accepted these answers on 2026-12-23.

### 8. The site

`apps/site`:

- `pages/index.html`, `pages/privacy.html`, `pages/support.html`, `pages/404.html`, `pages/style.css`, `pages/_headers`. The HTML uses `{{appName}}`, `{{publisher}}`, `{{supportEmail}}`, `{{privacyUrl}}`, `{{supportUrl}}` and `{{appStoreUrl}}`; no page contains the app name itself.
- `build.mjs [--brand <file>] [--out <dir>]` fills the placeholders from the brand file (HTML-escaped) into `<out>` (default `target/site`), copies `style.css` and `_headers`, and fails when a `{{` is left.
- `wrangler.jsonc`: `name` `apps-site`, `compatibility_date` `2026-12-01`, `assets` `{ "directory": "../../target/site", "html_handling": "auto-trailing-slash", "not_found_handling": "404-page" }`, no `main`, `routes` `[{ "pattern": "apps.kirsteins.me", "custom_domain": true }]`, `workers_dev` false, `preview_urls` false.
- `package.json`: `name` `site`, private, `wrangler` `4.173.1` as the only dev dependency, scripts `build` and `deploy` (`node build.mjs && wrangler deploy`, for self-hosters).
- `_headers` for `/*`: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
- `README.md`: what the site is, commands, the deploy record.

With `auto-trailing-slash`, `privacy.html` serves at `/privacy` with status 200.

Page content (plain HTML, one heading per section, no script, no third-party request):

- **Privacy** (`/privacy`): title "{{appName}} Privacy Policy", date "Last updated 2026-12-23". Sections: "Summary" (no account, no ads, no analytics, no tracking, no third-party SDKs; everything between phone and Mac is end-to-end encrypted); "What stays on your phone" (pairing keys in the Keychain, preferences); "What goes to your Mac" (messages, photos, files, the push token, all end-to-end encrypted; what the desktop app does with them is under the user's control on their Mac); "What the relay keeps" (the App Attest record of the table in Decision 7, why, and that revoking the phone deletes it; no messages, no IP addresses, no tokens, no logs); "Notifications" (generic text through Apple's push service; details sealed for the phone); "Service providers" (Cloudflare carries the relay connection and may process IP addresses to deliver it; Apple delivers notifications and checks App Attest); "Children" (not directed at children under 13); "Changes" and "Contact" (`{{supportEmail}}`).
- **Support** (`/support`): title "{{appName}} Support". Sections: "Pair your phone" (in the desktop app open Settings, Phone access, turn it on, Pair a phone, scan the code, allow the phone on the Mac); "Try the demo"; "If something does not work" (Desktop offline: open the desktop app and keep the Mac awake; Update needed: update the side the message names; camera denied: allow it in iOS Settings or paste the code; no notifications: allow them in iOS Settings); "Remove a phone" (Revoke in the desktop app); "Contact" (`{{supportEmail}}`); a link to the privacy policy.
- **Index** (`/`): the app name, one sentence, links to the App Store listing, support and privacy.
- **404**: "Page not found" and a link to `/`.

No page names pi-gui.

**Deploy** (build stage, Cloudflare MCP tools, never `wrangler login` or `wrangler deploy`): build to `target/site`; check that no Worker `apps-site`, no DNS record and no Workers domain for `apps.kirsteins.me` exist; start an assets upload session for `apps-site` with the file hashes; upload the files it asks for; upload the Worker with `PUT .../workers/scripts/apps-site` as an assets-only Worker: a multipart body with only the `metadata` part, holding `assets` (the completion JWT and the config `html_handling` `auto-trailing-slash`, `not_found_handling` `404-page`) and `compatibility_date`, and no `main_module` and no module part (checked in Cloudflare's "Direct Upload" docs, section "Upload static assets without a Worker script", read 2026-12-23 through the Cloudflare MCP docs tool; the API schema's note that a module is required describes Workers with code). File hashes in the manifest are the first 32 hex digits of each file's SHA-256, as those docs say; turn `workers.dev` and preview URLs off; attach `apps.kirsteins.me` with `PUT /accounts/{id}/workers/domains`; wait until both URLs answer 200. Record the steps, the date and the SHA-256 of each built file in `apps/site/README.md`. Only `apps-site` and its domain are added; nothing else in the account changes.

**Live check:** `node apps/site/scripts/check-live.mjs` builds the pages into a temporary folder, then fetches `privacyUrl` and `supportUrl` from the brand file over HTTPS. It fails unless each answers 200 with `content-type` `text/html`, its body equals the built file byte for byte, and it has the `X-Content-Type-Options: nosniff` header. So the live pages are the current repository text.

### 9. Desktop link

`apps/desktop/src/features/settings/app-store-link.ts` imports `branding/brand.json` (`import brand from "../../../../../branding/brand.json";`, resolved at build time; no copy of the values) and exports `APP_STORE_LINK = { name, url }` from `appName` and `appStoreUrl`.

Checked on 2026-12-23 with throwaway files (removed afterwards): with a probe `branding/brand.json` and this exact import in `apps/desktop/src/features/settings/`, plus a second module that imports it, `node scripts/check-renderer-boundary.mjs` passed ("Renderer boundary passed (279 first-party runtime source files)") and `tsc -p apps/desktop/tsconfig.json --noEmit` reported nothing for either file. The check resolves imports with TypeScript and refuses only main or preload code, runtime packages, Node built-ins and declaration-only targets; a JSON file in the repository is none of these (`resolveJsonModule` is on in `tsconfig.base.json`). The renderer already imports from outside `apps/desktop` (`workflow-board.tsx` imports `plugins/lifecycle/src/approval-title`), so Vite bundles such imports. A probe that imports `../../electron/main` was still refused, so the check was active.

In `SettingsPhoneSection`, the Phone access group gets one more row after the status: a link button with the text of message `settings.general.phoneAccess.appStore.link` with `{name}`, that calls `api.openExternal(APP_STORE_LINK.url)` like the other external links. Messages: en `"Get {name} for iPhone and iPad"`, zh-CN `"获取 iPhone 和 iPad 版 {name}"`. The row shows whether phone access is on or off. The messages hold no brand name.

Unit test `apps/desktop/tests/unit/phone-store-link.spec.ts`: renders `SettingsPhoneSection` to static markup (as `mermaid-fences.spec.ts` renders components) with phone access off and on, and asserts the link text "Get <appName> for iPhone and iPad" with `appName` read from the brand file, and that the link's URL is `appStoreUrl` (through an `href` or a `data-url` attribute the component sets).

### 10. Demo project name

In `crates/pi-remote-core/src/demo.rs` the project with id `demo-pi-gui` and name `pi-gui` becomes id `demo-app` and name `my-app`. Every test that names it changes with it: `crates/pi-remote-core/tests/demo.rs`, `tests/project_header.rs`, `apps/ios/PiUITests/DemoTests.swift`, `DemoTests+NewThread.swift`, `DemoTests+TypingStress.swift` (ids `project-demo-app`, `list-icon-demo-app`, `picker-icon-demo-app`, `new-thread-project-demo-app`, label `my-app`). A new cargo test asserts no demo project name, thread title or transcript text contains "pi-gui" (any case).

### 11. Store-worthy demo content

The demo is what App Review uses and what the screenshots show, so it must look like real work:

- `history(count)` in `demo.rs` keeps its count, its indexes and its kinds (user, assistant, tool by `index % 3`), but its texts come from a fixed list of 8 exchanges instead of "Question N", "Answer N" and "Ran step N". Exchange `k = (index / 3) % 8`:

| k | User | Assistant | Tool |
| --- | --- | --- | --- |
| 0 | Run the tests for the settings screen. | All 42 tests pass. | Ran pnpm test |
| 1 | Why does the build take so long? | The icons are rebuilt on every run. I cache them now, so a build takes 9 seconds instead of 40. | Read vite.config.ts |
| 2 | Rename the timeout option to timeoutMs. | Renamed it in the config, the docs and the two places that read it. | Edited src/config.ts |
| 3 | Add a test for the empty project list. | Added a test that starts with no projects and checks the empty state. | Edited test/projects.test.ts |
| 4 | Is the login page still used? | No. Nothing links to it since the new sign-in flow. I can remove it. | Searched for login.html |
| 5 | Remove it. | Removed the page and its route. The tests still pass. | Deleted src/login.html |
| 6 | Check the release notes for typos. | Fixed two typos and a broken link. | Edited CHANGELOG.md |
| 7 | Update the lock file. | Updated the lock file. Three packages got patch releases. | Ran pnpm install |

- The demo's models become provider `demo` with models `large` ("Large model", the default) and `fast` ("Fast model"), so the composer chip reads `demo:large`. No demo text or model names another company's product.
- Tests that read the old texts change with them: `DemoTests.testOpenThreadStreamsAndLoadsOlder` waits for `message-0` instead of the text "Question 0"; `testComposerLooksLikeTheDesktop` and the New thread test expect `demo:large` and `demo:fast`; any cargo test that reads a filler text reads the new one.
- The composer placeholder ("Ask pi to inspect the repo, ...") stays: it mirrors the desktop's composer and names the agent the desktop runs (see Non-Goals).

The cargo test `demo_names_no_other_product` checks Decisions 10 and 11 together.

### 12. Release docs

`apps/ios/README.md` gets a level-2 section "App Store release" after "TestFlight release":

- Commands: `ios.mjs screenshots`, `store.mjs upload`, `store.mjs status`, and where the brand file is.
- "The user submits the version for review by hand in App Store Connect, and handles App Review and the release. No script submits, and `store.mjs` refuses every submission endpoint."
- By-hand steps (the list under By-hand steps below).
- A level-3 "App Privacy" with the answers of Decision 7 and the reasoning table.
- A level-3 "Export compliance": `ITSAppUsesNonExemptEncryption` is false in `project.yml`, as in the user's other shipped apps (decided 2026-12-16); encryption declaration `76f822d9-7101-4c1a-a5a8-ca120617619a` is unused.
- A level-3 "App size": a table with the build number, the date, the universal download and install bytes, and those of one named iPhone model, read from `buildBundleFileSizes` of the build attached to the version, in MB (10^6 bytes); plus "No size tuning: TASK-360.51."

The "Mermaid cost" line "Size tuning ... is TASK-360.14" becomes "TASK-360.51".

## Review bar

What the scenario checks prove:

- The brand file is the only code or config file with the app name, and a new name in it reaches the iOS label, the store text and the pages (node tests on the tracked files and on a renamed copy). The desktop label reads it (desktop unit test).
- The store text fits App Store Connect's limits and names no other product. The demo shows realistic work with generic names (cargo test).
- The home screen label and the privacy manifest are right in the generated project and the manifest (node tests), and the build refuses an app whose display name is not the brand name (node test of the built plist check).
- The upload plan sets every listing field on the iOS version only and is idempotent, the status names every missing item, and no request can reach a submission endpoint (node tests with fixtures and a fake `fetch`).
- The screenshot command reuses its three simulators and runs only the store UI test (node test with a fake `simctl`, `xcodebuild` and `sips`), and the real run makes the right files at the right sizes from demo mode (the command itself, one focused UI test per simulator).
- The pages are built from the brand file and served by the Workers runtime with their headers (node test, local `wrangler dev`).
- The deliverable is live: the deployed pages equal the build (HTTPS check), and App Store Connect holds everything the API can read, with the version not submitted (read-only status check). Both need the network and the user's key; the lead runs them, CI does not.
- The workflow rule and the docs (node tests), and the live workflow and build (`testflight-status`, read only).

What they leave out, and how it is covered:

- App Privacy answers in App Store Connect: not readable through the API. The README lists them; the user enters them; App Store Connect refuses a submission without them.
- Whether App Review accepts the app: only the review shows it. The user handles it.
- The look of the screenshots: the implementer looks at each image once (tasks 4.3); the user sees them in App Store Connect before submitting.
- The desktop link opening a browser: the unit test checks the handler and URL, not Electron's `openExternal` itself (no e2e, epic rule).
- The other UI tests that the demo text change touches run in CI on the pull request, not locally.
- The workflow change if App Store Connect answers the API write with an error, and submission: by-hand steps below.

## Size

The change has 23 scenarios, more than the usual 12. It stays one change because its parts meet in one result, "version 1.0 is ready to submit", that only the last check can show: the screenshots need the demo and label changes, the upload needs the screenshots, the pages and an App Store eligible build of the new code, and the status needs all of them. Most scenarios are small node tests of pure functions; only three touch the outside world (screenshots, live pages, store status), and they come last. Split into slices, each slice would wait on the one before and reopen the same files (`brand.json`, `ios.mjs`, the README).

If the user prefers slices, they are, as backlog subtasks of TASK-360 in this order:

1. Brand file, home screen label, demo content, privacy manifest, desktop link and the TestFlight docs (8 scenarios, no external writes).
2. Privacy and support pages on `apps.kirsteins.me` (3 scenarios, Cloudflare deploy).
3. App Store eligible builds, screenshots, upload and status, release docs (12 scenarios, App Store Connect writes).

The design recommends one change.

## Risks / Trade-offs

- **The workflow write.** The workflow is not locked and the key writes to the API already; if the server still answers the `PATCH` with an error, the lead asks the user for the Xcode setting, and until then the status check fails on the build.
- **App Privacy cannot be checked.** The status check says so on every run. App Store Connect itself refuses a submission while App Privacy is unpublished, so the gap shows at the latest when the user submits.
- **Simulator device types** change with Xcode releases. The script names them and fails clearly when one is missing.
- **Live checks need the network and the key.** They are the deliverable, run by the lead, not by CI.
- **Device ID disclosure** is the stricter reading (the label shows "Data Not Linked to You: Identifiers"); the user chose it.
- **Review contact from Wordlike.** Checked present on 2026-12-23. If it is gone at build time, the status fails on the contact alone, and the lead reports it.

## Decided by the user (2026-12-23)

- Support address: `adorables.ambassade_0z@icloud.com` (iCloud Hide My Email), on both pages and as the support contact.
- App Review contact: copied read only from the App Store Connect review detail of the user's app Wordlike (Decision 6), never printed, never typed by the user.
- The store text names the companion only as "the desktop app"; App Privacy Device ID for App Functionality, not linked, no tracking; manual release; every territory except China mainland.

## By-hand steps

Only the user can do (by hand):

1. Only if App Store Connect answers the API write of the workflow with an error: Xcode > Product > Xcode Cloud > Manage Workflows > "TestFlight" > Archive - iOS > Deployment Preparation "TestFlight and App Store".
2. App Privacy in App Store Connect (App Privacy page): enter the answers of Decision 7 and publish.
3. Submit for review, answer App Review, release (manual release type).

The EU trader status needs no step: it is account-wide, Wordlike and Webometer are available in all 27 EU territories with no `TRADER_STATUS` content status (read 2026-12-23), and the status check fails if PadPi's territories show one.

Proposed follow-up task (for the lead to file): make the desktop name in phone-facing strings (pair screen, banner texts, camera usage text, the relay's notification title) come from the brand file.
