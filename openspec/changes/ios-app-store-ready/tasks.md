## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, texts, values, steps and paths. Use them as written. The store text and the page sections are the user's approved text: do not reword them.
- [x] 0.3 The support address is in Decision 1. Fill `~/.appstoreconnect/review-contact.json` (mode 600, outside the repository) as Decision 6 says: read only from the App Store Connect review detail of the latest version of the user's app Wordlike. Never print the values (logs, transcript, docs, pull request) and never ask the user for them. If Wordlike or its contact is missing, write no file and go on; `status` then names the contact as the one missing item.
- [x] 0.4 Run `pnpm install` once if the worktree has no `node_modules`.
- [x] 0.5 Never submit for review, never create a review submission, never release. Never run `wrangler login` or `wrangler deploy`. Never run the whole `PiUITests` or `DesktopE2ETests` suite, or a full test suite locally; CI on the pull request runs the rest.

## 1. Brand file (Decision 1)

- [x] 1.1 Write `branding/brand.json` word for word from Decision 1, with the user's support address.
- [x] 1.2 Write `branding/brand.mjs` with `loadBrand(file?)` and `fill(text, brand)`, and the store text renderer (`renderStoreText(brand)`: name, subtitle, description, keywords, promotional text, copyright, review notes, all filled and joined).
- [x] 1.3 Write `scripts/brand.test.mjs` with "the app name appears only in the brand file" (the rename test comes in 8.5). Add it to `test:guards` in the root `package.json`. Run its `Verified by` command.

## 2. iOS label, manifest, demo (Decisions 2, 7, 10)

- [x] 2.1 Add `writeBrandConfig` to `ios.mjs`; call it in `generate`, in `build` after `generateCore`, and in `buildApp` for its `projectDir` before xcodegen. Change `project.yml` as in Decision 2, regenerate, and commit the two Info.plists. Move the built plist checks into `builtAppProblems` and add the `CFBundleDisplayName` check; write "the build refuses an app whose display name is not the brand name" in `brand-name.test.mjs` and run it. Fix `ipad-layout.test.mjs` and any other test that runs xcodegen on a copy so it calls `writeBrandConfig`.
- [x] 2.2 Write `apps/ios/scripts/brand-name.test.mjs`. Run its `Verified by` command.
- [x] 2.3 Add the Device ID entry to `PrivacyInfo.xcprivacy` and the rule to `check-privacy-manifest.mjs` (Decision 7). Write the new test in `check-privacy-manifest.test.mjs`. Run the scenario's `Verified by` command.
- [x] 2.4 Rename the demo project (Decision 10), replace the filler texts and the demo models (Decision 11) in `demo.rs`, and change every cargo and UI test that names them. Write `demo_names_no_other_product` in `crates/pi-remote-core/tests/demo.rs`. Run its `Verified by` command, `node scripts/check-cargo-test.mjs pi-remote-core demo` for the other demo tests, and `node scripts/check-cargo-test.mjs pi-remote-core project_header`.
- [x] 2.5 Add `branding/brand.json` and `apps/ios/PiNotifications` to the app paths of `testflight-status` (Decision 2).

## 3. Workflow (spike result)

- [x] 3.1 In `workflowProblems`, require `APP_STORE_ELIGIBLE` with the problem text "The workflow must have exactly one action: an iOS archive of scheme Pi for TestFlight and the App Store." Update the fixtures of `ios.test.mjs` and write "an internal-only archive is a workflow problem". Run it.
- [ ] 3.2 Change the live workflow: read it, then `PATCH /v1/ciWorkflows/<id>` with the same `actions` but `buildDistributionAudience` `APP_STORE_ELIGIBLE`, and no other attribute. Read it back. If App Store Connect answers with an error, stop and tell the lead the exact error: the user then changes it in Xcode (design, by-hand step 1).
- [x] 3.3 Update the "TestFlight release" section of `apps/ios/README.md`: Deployment Preparation "TestFlight and App Store", the icon sentence of Decision 3, no word `placeholder`. Update the `required` list in `release-docs.test.mjs` as in the modified scenario, and run its `Verified by` command.
- [x] 3.4 When the branch is pushed with the brand and label changes, run `pnpm ios:testflight` and then `node apps/ios/scripts/ios.mjs testflight-status`.

## 4. Screenshots (Decision 5)

- [x] 4.1 The device types, runtime, sizes and demo screens were checked in design (Spike results). Read them; no new spike is needed.
- [x] 4.2 Write `screenshotProblems` in `store.mjs` and its test "a screenshot with a wrong name, size or alpha channel is a problem". Run it.
- [x] 4.3 Write `StoreScreenshotTests.swift`, the `screenshots` command and the `pi-ios-shots` simulators. Write "the screenshot command reuses its three simulators and runs only the store test" in `ios.test.mjs` with the existing fakes (extend them with a fake `sips`). Change the prune pattern (Decision 5) and write "prune also deletes the screenshot simulators of removed worktrees" in `ios.test.mjs` next to the existing prune test; run it and the existing "prune deletes only the simulators of removed worktrees". Run `pnpm check:ios`, then the scenario's `Verified by` command. Look at every image once: no keyboard, no spinner on the list, the card visible on `03-approval` and `01-approval`.

## 5. Desktop link (Decision 9)

- [x] 5.1 Write `app-store-link.ts`, the row in `SettingsPhoneSection` and the two messages. Write `phone-store-link.spec.ts`. Run its `Verified by` command and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/i18n.spec.ts`.
- [x] 5.2 Run the desktop typecheck and lint for the changed files (`pnpm --filter @pi-gui/desktop typecheck`, and the repository's lint command for the files).

## 6. Store script (Decision 6)

- [x] 6.1 Move the App Store Connect helpers to `apps/ios/scripts/asc.mjs` with an injectable `fetch`; `ios.mjs` imports them. Run `node --test apps/ios/scripts/ios.test.mjs`.
- [x] 6.2 Write `storeRequest` and "the store script refuses every submission endpoint before any request". Run it.
- [x] 6.3 Write "the store text fits the App Store limits and names no other product". Run it.
- [x] 6.4 Write `readState`, `planUpload` and "the upload plan sets every listing field from the brand file and only on the iOS version". Run it.
- [x] 6.5 Write `statusProblems`, the `upload` and `status` commands, and "the status names every missing item and a submitted version". Run it.

## 7. Site (Decision 8)

- [x] 7.1 Write `apps/site` (pages, `build.mjs`, `wrangler.jsonc`, `package.json`, `_headers`, `style.css`) and `apps/site/test/site.test.mjs` with "the pages are built from the brand file" and "the local Workers runtime serves the pages with their headers". Run both.
- [x] 7.2 Write `apps/site/scripts/check-live.mjs`.

## 8. Deploy and upload (external writes, build stage)

- [x] 8.1 Deploy the site through the Cloudflare MCP tools as in Decision 8. Record it in `apps/site/README.md` "Deployed run", write "the readme records the deploy" in `site.test.mjs`, and run the scenario's `Verified by` command.
- [x] 8.2 After 3.4 produced an App Store eligible build of the current code, run `node apps/ios/scripts/ios.mjs screenshots --no-build` if the screenshots are not current, then `node apps/ios/scripts/store.mjs upload`.
- [ ] 8.3 Run `node apps/ios/scripts/store.mjs status`. Fix what it names. Report to the lead what is left for the user (App Privacy, and anything only the user can do).
- [x] 8.4 Write the "App Store release" section of `apps/ios/README.md` (Decision 12) with the size read from the attached build, and fix the Mermaid cost line. Write "the readme describes the App Store release" in `release-docs.test.mjs`. Run it.
- [x] 8.5 Write "a new name in the brand file reaches every surface" in `scripts/brand.test.mjs`. Run it, and run "the app name appears only in the brand file" again.

## 9. Finish

- [ ] 9.1 Run every scenario's `Verified by` command once more. Push. In the pull request, list what the user must still do by hand (design, By-hand steps 1 to 3) and that the version is not submitted.
