## Tasks

Write each test first and see it fail before the code that makes it pass. Every test name below is the one in its scenario's `Verified by` line. Decisions are in design.md, numbered. Commit this change's `openspec/` files with the first scenario. Scenario checks are focused tests only: cargo tests, desktop unit tests and the two iOS tests, each run alone with `ios.mjs test --only`, which reuses the worktree's one simulator. Never run the whole PiUITests or DesktopE2ETests suite, no Electron e2e test and no live relay. After one build, add `--no-build` to later `ios.mjs test` runs when only test files changed.

## 0. Base

- [ ] 0.1 Merge `origin/jk` into this branch (no rebase), then run `pnpm install`.

## 1. Protocol (decisions 1 and 2)

- [ ] 1.1 Update `overlapping_ranges_agree_on_the_highest_common_version` in `crates/pi-remote-protocol/tests/versions.rs` to its new scenario (crate range 1 to 3, third desktop 1 to 2).
- [ ] 1.2 Write `upload_messages_have_the_documented_json_and_the_largest_chunk_fits_one_frame` in a new `crates/pi-remote-protocol/tests/uploads.rs`.
- [ ] 1.3 Add `UploadKind`, the four `Message` variants, `attachments` on `Send`, `Steer` and `Queue`, the four constants and the range 1 to 3. Export the new names. Fix every `ThreadAction` literal and pattern in the workspace. Regenerate the committed TypeScript and Swift, and extend `generated_types_match_the_rust_envelope`.
- [ ] 1.4 Update `crates/pi-remote-protocol/README.md` (`### Projection`) and `PROJECTION_NAMES` in `tests/readme.rs` as decision 1 says.

## 2. Desktop (decisions 3 to 6)

- [ ] 2.1 Write "uploads are put back together and checked like the composer, and an invalid one leaves nothing" in a new `apps/desktop/tests/unit/phone-uploads.spec.ts` (decision 9).
- [ ] 2.2 Write `apps/desktop/electron/remote/phone-uploads.ts`: the receiving part of decision 3.
- [ ] 2.3 Write "phone files land in the thread's folder with safe, unique names only when the message is sent" in the same spec file, then `take`, `safeUploadName`, `threadFolderName` and `dispose` (decisions 3 and 5).
- [ ] 2.4 Write "a phone message with attachments takes the window's path" in `apps/desktop/tests/unit/phone-commands.spec.ts` (decision 9). Then change `expectPhoneCommand`, `handlePhoneCommand`, `PhoneCommandHost`, add `phoneSubmitOptions`, and change `AppStore.submitPhoneMessage` (decision 6). The existing test "phone commands are checked and an invalid one changes nothing" must keep passing; update its fake `submit` to the new signature.
- [ ] 2.5 Add `imageBufferSize` (decision 4). Wire `PhoneUploads` into `PhoneView`, `phone-fake-host.ts` and `main.ts` (decision 6). The other tests in `tests/unit/phone-*.spec.ts` must keep passing.

## 3. Core (decisions 7 and 8)

- [ ] 3.1 Write `attachments_are_added_shown_removed_and_refused` in a new `crates/pi-remote-core/tests/uploads.rs`, then add `AttachKind`, `Attach`, `RemoveAttachment`, the view fields and the drafts of decision 7.
- [ ] 3.2 Write `attachments_upload_in_order_with_progress_and_then_the_message_is_sent`, then implement the outgoing send of decision 8: start, ticks, acks, results, the command, the allowed rules and the view.
- [ ] 3.3 Write `a_25_mb_upload_stays_under_the_relay_rate_limit_also_when_acknowledgements_stall` (decision 9), then hold image requests during a send.
- [ ] 3.4 Write `a_refused_or_interrupted_upload_sends_nothing_and_gives_the_attachments_back`, then implement `fail_upload` and the `session_end` hook.
- [ ] 3.5 Regenerate the Swift types of the core (the `typegen` test must pass). The existing core tests must keep passing.

## 4. iOS (decisions 10 and 11)

- [ ] 4.1 Add `Pi/Shell/AttachmentReader.swift` to the `PiUITests` sources in `project.yml`, write `testPicksBecomeAttachmentsTheDesktopAccepts` in a new `PiUITests/AttachmentReaderTests.swift`, then write `AttachmentReader`.
- [ ] 4.2 Write `testComposerShowsAttachmentsAndUploadProgress` in `PiUITests/DemoTests+Composer.swift`, then add the seam values, `ComposerAttachments.swift`, the attach menu with the pickers, the progress line and the camera usage text.
- [ ] 4.3 Run `pnpm check:ios` and `node apps/ios/scripts/ios.mjs build`; both must pass.

## 5. Finish

- [ ] 5.1 Run every scenario's `Verified by` command, `cargo test --locked -p pi-remote-protocol -p pi-remote-core`, `pnpm typecheck`, `pnpm lint` and `pnpm format:check`.
- [ ] 5.2 Review the diff for unused code and duplicate paths, as the repository's AGENTS.md asks.
