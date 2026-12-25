## Why

Every user of the desktop app should be able to install the companion iOS app from the App Store. Today the app ships only to internal TestFlight testers, and the App Store Connect record "PadPi" (app id `6848133447`) has an iOS version 1.0 with no text, no screenshots, no URLs, no category, no age rating, no price and no build. This change is backlog task TASK-360.14, part of epic TASK-360. The task ends when the version is ready to submit. The user submits it and handles App Review by hand.

## What Changes

- **One brand file.** A new file `branding/brand.json` holds every user-facing brand text: the app name "PadPi", the publisher, the support address, the store URL, the page URLs and the complete App Store text. The home screen label, the store listing, the web pages and the desktop's link label all read it. A rename touches only this file. A test fails when the app name appears in any other tracked code or config file. New folders, hosts, scripts and ids carry no brand name.
- **Home screen label.** The app's `CFBundleDisplayName` becomes "PadPi", and the notification extension's becomes "PadPi Notifications", both from the brand file through a generated xcconfig. The bundle id stays `me.kirsteins.pi`. The icon stays: the user approved the current icon as final.
- **App Store text.** English (U.S.) subtitle, description, keywords, promotional text, copyright, category Developer Tools and App Review notes, all in the brand file. The full text is in `design.md`. Approving the design is the user's choice of this text.
- **Screenshots.** `node apps/ios/scripts/ios.mjs screenshots` makes the App Store screenshots from demo mode on three reused simulators: iPhone 6.9" (1320 x 2868), iPhone 6.3" (1206 x 2622, the required iPhone size) and iPad 13" (2064 x 2752, required because the app runs on iPad). It writes JPEG files without alpha and checks every size.
- **Privacy and support pages.** A new static site in `apps/site` serves `https://apps.kirsteins.me/privacy` and `https://apps.kirsteins.me/support` from Cloudflare (Workers static assets, custom domain), deployed through the Cloudflare MCP tools like the relay. Its text takes the brand name from the brand file. This replaces criterion #3's "on the pi-gui website".
- **App Privacy answers.** Derived from the code of the app, the relay and the push path, documented in the iOS README with the reasoning. The only data the publisher keeps is the relay's per-pairing App Attest record, declared as Device ID, not linked to the user, not used for tracking, for App Functionality. The privacy manifest declares the same. App Store Connect's public API cannot set or read these answers, so the user enters them by hand from the documented list.
- **Export compliance.** Already set (`ITSAppUsesNonExemptEncryption` false). The README documents it for criterion #4. Nothing changes.
- **App Store eligible builds.** Xcode Cloud archives today with "TestFlight (Internal Testing Only)"; such builds (`buildAudienceType` `INTERNAL_ONLY`) cannot be attached to an App Store version. The workflow's archive action changes to "TestFlight and App Store" (`APP_STORE_ELIGIBLE`), through the API (the workflow is not locked for editing); only if App Store Connect answers that write with an error does the user change it in Xcode. `testflight-status` then requires the new setting.
- **Upload and a read-only check.** `node apps/ios/scripts/store.mjs upload` sets the listing, screenshots, URLs, category, age rating (4+), content rights, price (free), availability, review notes and contact, and attaches the newest App Store eligible build of the current code. It can never submit: its request function refuses every review submission endpoint. `node apps/ios/scripts/store.mjs status` reads App Store Connect (read only) and fails unless nothing the API can read is missing and the version is not submitted.
- **Desktop link.** The desktop's Phone access section in Settings shows "Get PadPi for iPhone and iPad", which opens the App Store listing. The name and URL come from the brand file.
- **Demo content.** App Review and the screenshots use the demo, so it must look like real work. The demo project "pi-gui" becomes "my-app", the filler entries "Question N", "Answer N" and "Ran step N" become realistic exchanges, and the demo models `claude-bridge:claude-opus-5-5` and `claude-sonnet-5-5` become `demo:large` and `demo:fast`. A capture spike found all three.
- **Release docs.** A new "App Store release" section in `apps/ios/README.md`: commands, by-hand steps, App Privacy answers, export compliance, the measured app size from App Store Connect, and that the user submits by hand.

Not in this change: submitting for review or releasing (the user does both by hand); Rust core size tuning (TASK-360.51); other languages; renaming the `Pi` targets, the scheme or the bundle id; changing in-app strings that name the desktop app; end-to-end tests.

## Capabilities

### New Capabilities

- `brand`: the one brand file, the rule that the app name lives only there, and that a rename reaches every surface.
- `app-store-listing`: the store text and its limits, the screenshot script, the upload that never submits, the read-only status check, and the App Privacy and release docs.
- `public-pages`: the privacy and support pages, their build from the brand file, the local Workers runtime test and the live check.

### Modified Capabilities

- `dogfood-release`: the Xcode Cloud workflow archives App Store eligible builds, and the TestFlight docs no longer call the icon a placeholder.
- `ios-app`: the home screen label comes from the brand file, the privacy manifest declares the relay's per-pairing identifier, and the demo project has a generic name.
- `desktop-phone-pairing`: the Phone access section links to the App Store listing.

## Impact

- New: `branding/brand.json`, `branding/brand.mjs` (load and fill), `scripts/brand.test.mjs`.
- iOS: `apps/ios/project.yml` (display names, config files), `apps/ios/Pi/Info.plist`, `apps/ios/PiNotifications/Info.plist`, `apps/ios/Pi/PrivacyInfo.xcprivacy`, `apps/ios/scripts/ios.mjs` (brand xcconfig, `screenshots`, workflow rule, prune), new `apps/ios/scripts/asc.mjs` (shared API helper), new `apps/ios/scripts/store.mjs` and `store.test.mjs`, new `apps/ios/PiUITests/StoreScreenshotTests.swift`, `apps/ios/scripts/check-privacy-manifest.mjs`, `apps/ios/scripts/release-docs.test.mjs`, `apps/ios/README.md`.
- Core: `crates/pi-remote-core/src/demo.rs` and the tests and UI tests that name the demo project.
- Site: new `apps/site` (pages, build script, Wrangler config, tests, README).
- Desktop: `apps/desktop/src/features/settings/settings-phone-section.tsx`, a small link module, `en.ts` and `zh-CN.ts` messages, a new unit test.
- External, done in the build stage: App Store Connect (workflow setting, listing, screenshots, build), Cloudflare (Worker `apps-site` and the custom domain `apps.kirsteins.me`).
