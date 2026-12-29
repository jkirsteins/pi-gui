## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. If `SUPPORTED_VERSIONS` there is above 17, use the next free number instead of 18 in the code, the specs and `design.md`, and tell the lead.
- [x] 0.2 Read `design.md` first. It has the names, numbers and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`. Commit after each scenario that passes. Open a draft pull request with `--base jk` at the first push.

## 1. Protocol (Decisions 2 and 3)

- [x] 1.1 In `crates/pi-remote-protocol/tests/large_images.rs`, write the scenario of `specs/remote-protocol/spec.md` and see it fail. Add `large`, `LARGE_IMAGES_SINCE_VERSION` and version 18. Change the checks for version 17 in `tests/versions.rs`, `mcp_waits.rs`, `message_ids.rs`, `subthread_cards.rs` and `decisions.rs`, and run `scripts/remote-protocol-types.test.mjs`. Generate the TypeScript and Swift types again. Update the README. Run both `Verified by` commands of the spec.

## 2. Desktop sends copies and large images (Decisions 1 to 3)

- [x] 2.1 Write `apps/desktop/tests/unit/phone-image-copy.spec.ts` with its scenario. Add `phone-image-copy.ts`. Make the HEIC checks with `sips -g`.
- [x] 2.2 In `apps/desktop/tests/unit/phone-images.spec.ts`, set the existing test to version 17 and write the large image scenario. Pass the phone's version and `large` through `phone-view.ts` and `phone-images.ts`.
- [x] 2.3 Write the pacing scenario. Add the queue and the bucket to `phone-view.ts`. Run the whole `phone-images`, `phone-icons` and `phone-view` spec files.

## 3. Phone core loads faster (Decisions 2 to 4)

- [x] 3.1 Change `ImageOperation` to pieces. Update the two modified scenarios of `specs/remote-client-core/spec.md` in `crates/pi-remote-core/tests/images.rs` and `tests/new_thread.rs`.
- [x] 3.2 Write the two scenarios on several pages and on held images. Add the window, the continue after a snapshot, `Held`, `LoadLargeImage`, the second place and `ImageBroken` to `images.rs`.
- [x] 3.3 Generate the app's types again.

## 4. App: files, progress and GIFs (Decisions 4 and 7)

- [x] 4.1 Write `apps/ios/PiUITests/ImageFilesTests.swift` with its scenario. Add `ImageFiles.swift` and use it in `CoreShell.swift`.
- [x] 4.2 Write `apps/ios/PiUITests/AnimatedImageTests.swift` with its scenario. Add `AnimatedImage.swift`.
- [x] 4.3 Draw the bar, its text, "Tap to load" and named images in `TranscriptImage.swift`, with the names for tests from Decision 7. Task 6.3 checks them on the screen.
- [x] 4.4 Add a line on the temporary image files to `docs/remote-threat-model.md`.

## 5. Images for paths in text (Decision 5)

- [x] 5.1 Write `crates/pi-client-core/tests/image_paths.rs` with its scenario. Add `image_paths.rs`, move `local_image` and `display_source` there, and add the binding and the export.
- [x] 5.2 Write the phone's scenario in `crates/pi-remote-core/tests/markdown.rs`. Add named images to `markdown.rs` and `mirror.rs`.
- [x] 5.3 Write the window's scenario in `apps/desktop/tests/core/inline-images.spec.ts`. Add `path-images.ts`, the `pathImages` prop and the style. Run the whole spec file and the workspace file link and annotation specs.

## 6. Full-screen viewer (Decisions 6 to 8)

- [x] 6.1 Write `crates/pi-remote-core/tests/viewer.rs` with its two scenarios. Add `viewer.rs`, the events and the view.
- [x] 6.2 Add `ImageViewer.swift`, with the same `ImagePlaceholder` for an image that is not loaded, and open it from `TranscriptImage.swift`. Pass the entry index from the reply, message and question views.
- [x] 6.3 Write the simulator scenario in `apps/desktop/tests/production/ios-app.spec.ts` and `apps/ios/PiUITests/DesktopE2ETests+Images.swift`. Make the first page end early with long replies, not with many messages.
  - Hold the GIF's transfer in the test, not in product code. Before the phone pairs, use `electronApp.evaluate` to wrap `read` on the prototype of a `FileHandle` from `process.getBuiltinModule("fs/promises")`. A read waits while its position is at or after the hold and the file has 5000000 bytes. Start the hold at 1975500.
  - Fill the GIF with zero bytes up to exactly 5000000.
  - The XCUITest asks for the next step with a file, as `PI_E2E_WANT_FILE` does today: first move the hold to 3975500, then end it. It asks only after it saw the state before. End the hold in the test's `finally` too.

## 7. Finish

- [x] 7.1 Look at screenshots of the bar, "Tap to load" and the viewer, in light and dark, portrait and landscape, and of a path image on the desktop.
- [x] 7.2 Run `node scripts/check-client-core-owner.mjs`, `node apps/ios/scripts/ios.mjs guardrails` and the baseline checks in `docs/ci-baseline.md`. Fix what this change broke.
- [x] 7.3 Review the diff for unused code and duplicate paths. Commit and push.

## Review fix round 1

The plans, the evidence and the tests are in `design.md`, section "Review fix round 1". Write each test first and see it fail, then fix. Commit and push after each one.

- [x] R1.1 (finding 1, rule 4) `sips` reads only a checked private copy made through the open handle: `phone-image-copy.ts`, `phone-images.ts`. Test `a copy is made from the file that was checked, and only while it is an image` in `phone-image-copy.spec.ts`.
- [x] R1.3 (finding 3, rule 1) Move `PhoneImageQueue` to `phone-image-queue.ts`; read the answer before taking the token. Test `a page read that waits lets no more than 32 pages out at once` in `phone-images.spec.ts`.
- [x] R1.4 (finding 4, rule 2) A refused first request of a resumed attempt starts again from 0: `on_image_missing` in `images.rs`. Test `a_resumed_image_that_became_shorter_starts_again` in `crates/pi-remote-core/tests/images.rs`.
- [x] R1.5 (finding 5, rule 2) A PNG not known after 1000 chunks counts as animated: `isAnimated`. Test `a PNG with acTL after more than 1000 chunks counts as animated` in `phone-image-copy.spec.ts`.
- [x] R1.6 (finding 6, rule 1) Drive paths decode to one form: `decoded_path`. Test `a_windows_file_url_and_its_drive_path_are_one_image` in `crates/pi-client-core/tests/image_paths.rs`.
- [x] R1.7 (finding 7, rule 2) `ViewerPageSync` decides the page after a swipe; a cancelled swipe shows the core's place. Tests `ViewerPageSyncTests` (two tests); add the file to `PiUITests` in `project.yml`.
- [x] R1.8 (finding 8, rule 2) Remove `Viewer.asked`. Test `a_section_a_snapshot_dropped_is_asked_again` in `crates/pi-remote-core/tests/viewer.rs`.
- [x] R1.9 Run each new test, every `Verified by` command of the scenarios in `desktop-remote-api`, `remote-client-core` and `inline-images`, the two `ios-app` store and GIF tests, and `node apps/ios/scripts/ios.mjs guardrails`. Run the simulator scenario if the machine allows it.

Refuted:
- Finding 2 (queued answers after a thread switch): no new access. Each answer is checked against the open thread when it arrives, the phone may open that thread again at any time, and `origin/jk` already sends after a switch (`phone-view.ts` line 286). What is left is a few stale pages that the phone drops: a bandwidth cost with no material consequence, so it meets no rule.

## Review fix round 2

The plans, the evidence and the tests are in `design.md`, section "Review fix round 2". Write each test first and see it fail, then fix. Commit and push after each one.

- [ ] R2.1 (finding A, rule 2) Copying the file into the temp folder stops after the time limit, with an `AbortController` and `setTimeout`, not `AbortSignal.timeout`. `PhoneImageCopies` takes `timeoutMs`. Test `a copy whose source does not finish in time gives the original` in `phone-image-copy.spec.ts`.
- [ ] R2.2 (finding B, rule 1) `drive_form` strips the leading `/` only for a `file://` source. Test `a_posix_path_that_looks_like_a_drive_stays_its_own_image` in `crates/pi-client-core/tests/image_paths.rs`.
- [ ] R2.3 (finding C, rule 2) `swipeEnded` shows the core's place when the shown page left the list. Test `testASwipeThatLandsOnAFailedImageShowsTheCoresPlace` in `ViewerPageSyncTests.swift`.
- [ ] R2.4 Run the three new tests, the tests of round 1, the whole `phone-image-copy.spec.ts`, `phone-images.spec.ts` and `crates/pi-client-core/tests/image_paths.rs`, every `Verified by` command of `inline-images` and `desktop-remote-api`, and `node apps/ios/scripts/ios.mjs guardrails`.
