## Tasks

Write each test first and see it fail before the code that makes it pass. Every test name below is the one in its scenario's `Verified by` line. Decisions are in design.md, numbered. Commit this change's `openspec/` files with the first scenario. Scenario checks are waived locally for this task: GitHub CI runs them. Keep edits to `CardBar.swift`, `ThreadScreen.swift` and `LayoutTests.swift` to what decisions 13 and 15 name.

## 0. Base

- [ ] 0.1 Merge `origin/jk` into this branch (no rebase). It brings TASK-360.32: simulator reuse in `ios.mjs test`, `ios.mjs prune-simulators`, the new `CardBar` frame, `ComposerBar(core:, composer:, card:)` and `StreamingMark`. Do this before any other task and before any simulator run.

## 1. Protocol (decisions 1 and 2)

- [ ] 1.1 Update `overlapping_ranges_agree_on_the_highest_common_version` in `crates/pi-remote-protocol/tests/versions.rs` for the range 1 to 2 and the third pair, and extend `generated_types_match_the_rust_envelope` in `tests/generated.rs` with the new type names and the five JSON strings of decision 2.
- [ ] 1.2 Add `ToolCall`, the three `TranscriptEntry` fields, `ImageSource`, `ImagePage`, the three `Message` variants, `IMAGES_SINCE_VERSION`, `MAX_IMAGE_BYTES` and the version range 1 to 2. Export the new names from `lib.rs`. Regenerate the committed TypeScript and Swift. Fix every `TranscriptEntry` literal in the workspace.
- [ ] 1.3 Update `crates/pi-remote-protocol/README.md`: the `### Projection` section names `image_request`, `image_page` and `image_missing`, says they need version 2, and describes the paging of decision 4 and the 4 MiB cap.

## 2. Desktop (decisions 3 and 4)

- [ ] 2.1 Write "entries carry attachment names, the tool call and the worked time" in `apps/desktop/tests/unit/phone-projection.spec.ts`. Update the expected entries of the existing projection tests for the new fields; their scenario texts stay true.
- [ ] 2.2 Move the marker loop to `apps/desktop/contracts/turn-markers.ts` (`turnMarkerPositions`) and call it from `buildDisplayTimelineItems`; `tests/unit/timeline-turns.spec.ts` must keep passing.
- [ ] 2.3 Fill `images`, `tool` and `worked_ms` in `phone-projection.ts`, add `projectAttachments` and `PhoneTranscript.attachments`, fill it in `phone-view.ts`, and compare whole entries in `sameEntry`.
- [ ] 2.4 Write "image requests get pages of the open thread's images and image_missing for everything else" in a new `apps/desktop/tests/unit/phone-images.spec.ts`, with real files in a temporary folder and a phone view from `phone-fake-host.ts`.
- [ ] 2.5 Export `sniffImageType` and `IMAGE_EXTENSIONS` from `electron/conversation/local-images.ts`, write `electron/remote/phone-images.ts`, and handle `image_request` in `phone-view.ts`.

## 3. Core (decisions 5 to 11)

- [ ] 3.1 Add `merman` to `crates/pi-remote-core/Cargo.toml` as in decision 10, and the files `assets/Inter-Regular.ttf` and `assets/Inter-OFL.txt` from the Inter 4.1 release (`https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip`, files `extras/ttf/Inter-Regular.ttf` and `LICENSE.txt`).
- [ ] 3.2 Write `markdown_images_become_blocks_or_fallback_and_html_shows_source` in `tests/markdown.rs` (replacing `markdown_images_and_html_show_source`), change `finished_reply_highlights_once_and_is_cached` to add a tool entry instead of a user entry, then implement decision 5.
- [ ] 3.3 Write `a_diagram_draws_in_light_and_dark_and_a_broken_one_fails` in a new `tests/diagrams.rs`, then add `src/diagram.rs`, the diagram block (decision 6), `Event::Appearance` and the diagram part of `LoadImage` (decision 10).
- [ ] 3.4 Update `consecutive_tool_entries_fold_into_one_group` in `tests/items.rs` to its new scenario, then implement decisions 7 and 8.
- [ ] 3.5 Write `images_load_in_order_page_by_page_and_fail_cleanly` in a new `tests/images.rs`. Give `FakeDesktop` in `tests/common/mod.rs` a way to answer the handshake with a chosen version range (for the version 1 phone), and make the test `Shell` record image effects. Then implement decision 9 and the `Effect::Image` effect.
- [ ] 3.6 Change the demo thread `demo-4` and its image answers, and add the slow image of `demo-3` (decision 11). The existing demo tests must keep passing.
- [ ] 3.7 Make `cargo test -p pi-remote-core`, `node scripts/check-remote-core-portable.mjs` and `pnpm check:rust` pass. While the task state waives local checks, CI runs them; fix what CI reports.

## 4. iOS (decisions 12, 13 and 15)

- [ ] 4.1 Write `DemoTests.testTranscriptDrawsLikeTheDesktop`, `DemoTests.testCardOptionsTickLikeCheckboxes` and `LayoutTests.testTranscriptControlsAreBigEnoughToTap` as decision 15 says.
- [ ] 4.2 `CoreShell`: the image effect, the cache, `imageVersion`, `broken`, `image(_:)` and `isBroken(_:)`. `RootView`: `.environmentObject(core)` and the `Appearance` events.
- [ ] 4.3 `Theme.swift` additions, `TranscriptImage.swift`, `WorkedLine.swift`, and the changes to `ReplyView.swift` (`BlocksView`, code colours, image and diagram blocks), `MessageView.swift`, `ToolGroupView.swift`, `QuestionView.swift`, `CardBar.swift` (answer controls only) and `ThreadScreen.swift`.
- [ ] 4.4 The checks for this part are the three new UI tests, run one at a time with `node apps/ios/scripts/ios.mjs test --only <Target/Class/test>`, plus `--only PiUITests/DemoTests/testToolCallsFold` and `--only PiUITests/DemoTests/testDemoApprovalIsReadAndAnswered`, which use the changed views, plus `pnpm check:ios` and the app build. Never use the whole `PiUITests` or `DesktopE2ETests` suite. While the task state waives local checks, do not run them; CI and the TestFlight build do.

## 5. Docs and final checks

- [ ] 5.1 Add `## Mermaid cost` to `apps/ios/README.md` after "Markdown cost", with the re-measured before, after and added sizes for the repository's release profile (decision 14) and the same commands.
- [ ] 5.2 Review the diff for dead code (the old `running` field of tool rows, `Skip::Image` without alt text, the old `MessageView(text:)`). Run `pnpm check` and every scenario's `Verified by` command only if the task state no longer waives local checks; otherwise push and fix what CI reports.
