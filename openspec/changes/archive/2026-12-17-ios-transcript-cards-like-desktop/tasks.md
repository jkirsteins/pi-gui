## Tasks

Write each test first and see it fail before the code that makes it pass. Every test name below is the one in its scenario's `Verified by` line. Decisions are in design.md, numbered. Commit this change's `openspec/` files with the first scenario. Scenario checks are waived locally for this task: GitHub CI runs them. Keep edits to `CardBar.swift`, `ThreadScreen.swift` and `LayoutTests.swift` to what decisions 13 and 15 name.

## 0. Base

- [x] 0.1 Merge `origin/jk` into this branch (no rebase). It brings TASK-360.32: simulator reuse in `ios.mjs test`, `ios.mjs prune-simulators`, the new `CardBar` frame, `ComposerBar(core:, composer:, card:)` and `StreamingMark`. Do this before any other task and before any simulator run.

## 1. Protocol (decisions 1 and 2)

- [x] 1.1 Update `overlapping_ranges_agree_on_the_highest_common_version` in `crates/pi-remote-protocol/tests/versions.rs` for the range 1 to 2 and the third pair, and extend `generated_types_match_the_rust_envelope` in `tests/generated.rs` with the new type names and the five JSON strings of decision 2.
- [x] 1.2 Add `ToolCall`, the three `TranscriptEntry` fields, `ImageSource`, `ImagePage`, the three `Message` variants, `IMAGES_SINCE_VERSION`, `MAX_IMAGE_BYTES` and the version range 1 to 2. Export the new names from `lib.rs`. Regenerate the committed TypeScript and Swift. Fix every `TranscriptEntry` literal in the workspace.
- [x] 1.3 Update `crates/pi-remote-protocol/README.md`: the `### Projection` section names `image_request`, `image_page` and `image_missing`, says they need version 2, and describes the paging of decision 4 and the 4 MiB cap.

## 2. Desktop (decisions 3 and 4)

- [x] 2.1 Write "entries carry attachment names, the tool call and the worked time" in `apps/desktop/tests/unit/phone-projection.spec.ts`. Update the expected entries of the existing projection tests for the new fields; their scenario texts stay true.
- [x] 2.2 Move the marker loop to `apps/desktop/contracts/turn-markers.ts` (`turnMarkerPositions`) and call it from `buildDisplayTimelineItems`; `tests/unit/timeline-turns.spec.ts` must keep passing.
- [x] 2.3 Fill `images`, `tool` and `worked_ms` in `phone-projection.ts`, add `projectAttachments` and `PhoneTranscript.attachments`, fill it in `phone-view.ts`, and compare whole entries in `sameEntry`.
- [x] 2.4 Write "image requests get pages of the open thread's images and image_missing for everything else" in a new `apps/desktop/tests/unit/phone-images.spec.ts`, with real files in a temporary folder and a phone view from `phone-fake-host.ts`.
- [x] 2.5 Export `sniffImageType` and `IMAGE_EXTENSIONS` from `electron/conversation/local-images.ts`, write `electron/remote/phone-images.ts`, and handle `image_request` in `phone-view.ts`.

## 3. Core (decisions 5 to 11)

- [x] 3.1 Add `merman` to `crates/pi-remote-core/Cargo.toml` as in decision 10, and the files `assets/Inter-Regular.ttf` and `assets/Inter-OFL.txt` from the Inter 4.1 release (`https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip`, files `extras/ttf/Inter-Regular.ttf` and `LICENSE.txt`).
- [x] 3.2 Write `markdown_images_become_blocks_or_fallback_and_html_shows_source` in `tests/markdown.rs` (replacing `markdown_images_and_html_show_source`), change `finished_reply_highlights_once_and_is_cached` to add a tool entry instead of a user entry, then implement decision 5.
- [x] 3.3 Write `a_diagram_draws_in_light_and_dark_and_a_broken_one_fails` in a new `tests/diagrams.rs`, then add `src/diagram.rs`, the diagram block (decision 6), `Event::Appearance` and the diagram part of `LoadImage` (decision 10).
- [x] 3.4 Update `consecutive_tool_entries_fold_into_one_group` in `tests/items.rs` to its new scenario, then implement decisions 7 and 8.
- [x] 3.5 Write `images_load_in_order_page_by_page_and_fail_cleanly` in a new `tests/images.rs`. Give `FakeDesktop` in `tests/common/mod.rs` a way to answer the handshake with a chosen version range (for the version 1 phone), and make the test `Shell` record image effects. Then implement decision 9 and the `Effect::Image` effect.
- [x] 3.6 Change the demo thread `demo-4` and its image answers, and add the slow image of `demo-3` (decision 11). The existing demo tests must keep passing.
- [x] 3.7 Make `cargo test -p pi-remote-core`, `node scripts/check-remote-core-portable.mjs` and `pnpm check:rust` pass. While the task state waives local checks, CI runs them; fix what CI reports.

## 4. iOS (decisions 12, 13 and 15)

- [x] 4.1 Write `DemoTests.testTranscriptDrawsLikeTheDesktop`, `DemoTests.testCardOptionsTickLikeCheckboxes` and `LayoutTests.testTranscriptControlsAreBigEnoughToTap` as decision 15 says.
- [x] 4.2 `CoreShell`: the image effect, the cache, `imageVersion`, `broken`, `image(_:)` and `isBroken(_:)`. `RootView`: `.environmentObject(core)` and the `Appearance` events.
- [x] 4.3 `Theme.swift` additions, `TranscriptImage.swift`, `WorkedLine.swift`, and the changes to `ReplyView.swift` (`BlocksView`, code colours, image and diagram blocks), `MessageView.swift`, `ToolGroupView.swift`, `QuestionView.swift`, `CardBar.swift` (answer controls only) and `ThreadScreen.swift`.
- [x] 4.4 The checks for this part are the three new UI tests, run one at a time with `node apps/ios/scripts/ios.mjs test --only <Target/Class/test>`, plus `--only PiUITests/DemoTests/testToolCallsFold` and `--only PiUITests/DemoTests/testDemoApprovalIsReadAndAnswered`, which use the changed views, plus `pnpm check:ios` and the app build. Never use the whole `PiUITests` or `DesktopE2ETests` suite. While the task state waives local checks, do not run them; CI and the TestFlight build do.

## 5. Docs and final checks

- [x] 5.1 Add `## Mermaid cost` to `apps/ios/README.md` after "Markdown cost", with the re-measured before, after and added sizes for the repository's release profile (decision 14) and the same commands.
- [x] 5.2 Review the diff for dead code (the old `running` field of tool rows, `Skip::Image` without alt text, the old `MessageView(text:)`). Run `pnpm check` and every scenario's `Verified by` command only if the task state no longer waives local checks; otherwise push and fix what CI reports.

## Review fix round 1

Findings from the review of PR #191 at `55564545`. I checked all five against the code and accepted all five. No scenario text and no `Verified by` command changes: each new check is a step in the existing scenario's test, and every scenario's text stays true. Design decisions 2, 4, 9 and 13 get the changes below. Write each test step first and see it fail before the fix.

- [x] R1.1 (finding 1, rule 2: a reachable trigger lets the desktop release bytes outside decision 4's allowlist) `isReferenced` in `apps/desktop/electron/remote/phone-images.ts` counts the text of every projected entry. A tool entry's text is its label, and a question entry's text is its heading, so a tool label naming a local PNG releases that file. Fix: test only entries with `entry.kind === EntryKind.User || entry.kind === EntryKind.Assistant` (import `EntryKind` from the generated protocol types); the question-section loop stays. Test: in `apps/desktop/tests/unit/phone-images.spec.ts`, in the existing test, add to thread T a tool row whose label is `Read <folder>/tool.png`, create `tool.png` as a valid 2000-byte PNG in the temporary folder, request the file `tool.png` at offset 0, and expect one `image_missing` for it. It fails before the fix because the label passes the reference check and a page comes back.

- [x] R1.2 (finding 2, rule 2: a file rewritten between two reads breaks the invariant that every page 0 starts with an image signature) `readFile` sniffs a 12-byte head read and then reads page bytes in a second read, so page 0 can differ from what was checked. Fix: replace `readFile` with an exported `readImagePage(handle: Pick<FileHandle, "stat" | "read">, offset: number, room: number): Promise<{ total: number; bytes: Buffer } | undefined>`. It calls `stat()` and returns undefined unless `isFile()` and `size <= MAX_IMAGE_BYTES` and `offset < size`. For `offset === 0` it reads the page once (`Math.min(room, size)` bytes at position 0) and sniffs the first 12 bytes of that same buffer. For `offset > 0` it reads the 12-byte head at 0, sniffs it, then reads the page at `offset`. It returns undefined when the sniff fails. `imageMessage` opens the handle as today, calls `readImagePage`, and closes the handle in `finally`. Test: a second test in `phone-images.spec.ts`, "page 0 is the bytes whose signature was checked", calls `readImagePage` with a fake handle: `stat` gives a regular file of 3000 bytes; the first `read` call fills the buffer with a PNG signature followed by zeros, and every later call fills it with the text `not an image`. Expect the result's bytes to start with the PNG signature. It fails before the fix because the page comes from the second read. Export nothing else.

- [x] R1.3 (finding 3, rule 2: on a version 1 desktop a queued request is sent after reconnect, and the old desktop drops the session) `load_image` queues while there is no session, and `pump_images` and `restart_image` send without a version check. Fix in `crates/pi-remote-core/src/images.rs`: add `fn images_unsupported(&self) -> bool { self.session_version().is_some_and(|v| v < IMAGES_SINCE_VERSION) }` and `fn fail_all_images(&mut self)`, which sets `Failed(String::new())` for the key of `current` and every queued key, and clears both. At the start of `pump_images` and `restart_image`, when `images_unsupported()`, call `fail_all_images()` and return `Command::done()`. `load_image` keeps its own early failure. Test: add steps to `images_load_in_order_page_by_page_and_fail_cleanly` in `tests/images.rs`, in its version 1 part: with the version 1 desktop (`versions` 1 to 1), close the socket (`shell.closed(...)`), send `LoadImage` for `file:/tmp/s.png` while disconnected (it is loading), reconnect with `connect_and_handshake` against the same version 1 desktop and deliver a snapshot of thread T; expect the desktop to read no `image_request` and the image to be failed. It fails before the fix because the snapshot pumps the queue and sends `image_request`.

- [x] R1.4 (finding 4, rule 2: a late `image_missing` from a request abandoned by a restart fails the restarted transfer) `image_missing` carries no offset, so the core cannot tell an abandoned request's answer from the current one's. Fix: the protocol's `ImageMissing` gains `offset: u32`, the offset of the request it answers (a required field: version 2 is new in this change and has no released peer). Update `envelope.rs`, regenerate the TypeScript and Swift, and change the `image_missing` JSON in `generated_types_match_the_rust_envelope` to `{"type":"image_missing","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.png"}},"offset":0}}`. Desktop: `missing(thread, image, offset)` echoes the request's offset in every case. Demo: its two `ImageMissing` answers echo the request's offset. Core: `on_image_missing(thread, image, offset)` fails the transfer only when, in addition, `offset as usize == current.bytes.len()`. README `### Projection`: `image_missing` names the offset it answers. Design decisions 2, 4 and 9 say the same. Tests: in `phone-images.spec.ts` expect every `image_missing` to carry its request's offset (the past-the-end `shot.png` request's offset included). In `tests/images.rs`, after "a new snapshot arrives" and its request at offset 0, deliver `ImageMissing` for the attachment with offset 48000 and expect the image still loading and no new request; the existing pages from offsets 0 and 48000 then finish it as today. It fails before the fix because the late missing fails the transfer (and the test does not compile without the field).

- [x] R1.5 (finding 5, rule 2: a reopened thread shows a cached diagram as a placeholder forever) Opening a thread forgets every image state. `DiagramView` draws the PNG only in state Ready, and `LoadsImage` sends `LoadImage` only when the cache has no image, so a cached diagram never asks again. The diagram must be drawn again anyway, because the appearance may have changed while the thread was closed and the core redraws only Ready diagrams. Fix in `apps/ios/Pi/Views/TranscriptImage.swift`, `LoadsImage`: when `key.hasPrefix("mermaid:")` and the state is `nil`, send `.loadImage(key:)` even when the cache holds an image; otherwise the rule stays (an attachment or file image with a cached picture is shown and not fetched again). `DiagramView` stays as it is: the core's synchronous redraw makes it Ready with fresh bytes. Design decision 13 says the same. Test: add steps to `DemoTests.testTranscriptDrawsLikeTheDesktop` in `DemoTests+Transcript.swift`: after the first diagram shows "loaded" in "Update dependencies", tap Back, open `demo-4` again, and wait up to 10 seconds for the first `diagram-mermaid:` element's value "loaded". It fails before the fix because the value stays "loading".

- [x] R1.6 Commit the `openspec/` edits of this round (tasks.md and design.md) with the fixes. Push. Local scenario checks stay waived; CI runs them.

Notes, not changed:

- The protocol check-coverage note: it meets no blocking rule (no failing check named for a failure inside the review bar), and R1.4 adds the `image_missing` JSON with its offset to the existing generated-types test.
- Symlinks and dot segments in a named path: decision 4 copies the window's own `localImagePath` rule, which also follows them on POSIX on purpose (`local-images.ts`: folding `..` before the file system could pick another file). The path must still be named in the transcript and pass every file check. No blocking rule applies.

## Review fix round 2

Findings from the second review pass at `0dc9e427`. One BLOCKING finding stays open, plus a NOTE about a spec edit. I accepted both. No scenario text changes, and no `Verified by` command changes. Design decisions 2, 4, 9 and 11 get the changes below. Write each test step first and see it fail before the fix.

- [x] R2.1 (finding 4 again, rule 2: an answer to an abandoned request can still fail the restarted transfer when both requests have the same offset) R1.4's offset guard tells offsets apart, not attempts. Example: an old read at offset 0 of an invalid file answers `image_missing` after a snapshot restarted the transfer at offset 0 and the file became valid. The core then fails the new transfer and drops its good page. The same happens at a later offset once the restarted transfer reaches it. Fix: every request carries an attempt number, and the desktop echoes it.
  - Protocol (`envelope.rs`): `Message::ImageRequest`, `ImagePage` and `Message::ImageMissing` each gain a last field, `attempt: u32` ("the attempt of the request; the answer echoes it"). It is required, which is safe because version 2 has no released peer. Regenerate the TypeScript and Swift. In `generated_types_match_the_rust_envelope`, the four image JSON strings become:
    - `{"type":"image_request","content":{"thread":"t","image":{"type":"attachment","content":{"entry":0,"index":0}},"offset":0,"attempt":1}}`
    - `{"type":"image_request","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.png"}},"offset":48000,"attempt":2}}`
    - `{"type":"image_page","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.png"}},"offset":0,"total":3,"data":"AAEC","attempt":1}}`
    - `{"type":"image_missing","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.png"}},"offset":0,"attempt":1}}`
  - README `### Projection`: one sentence. A request carries an attempt number. Every `image_page` and `image_missing` echoes it. The phone ignores an answer whose attempt is not its current one.
  - Core (`src/images.rs`):
    - `Images` gains `attempts: u32`, and `Transfer` gains `attempt: u32`.
    - A new `fn next_attempt(&mut self) -> u32` returns `self.images.attempts` after `wrapping_add(1)`.
    - `pump_images` sets `attempt: self.next_attempt()` when it starts a transfer. `restart_image` sets `current.attempt = self.next_attempt()` before it requests offset 0.
    - `request_image` sends `attempt: current.attempt`.
    - `on_image_page` ignores a page unless `page.attempt == current.attempt`, on top of the checks it has.
    - `on_image_missing(thread, image, offset, attempt)` fails the transfer only when `attempt == current.attempt`, on top of the thread, source and offset match.
    - `forget_images` keeps the counter, `self.images = Images { attempts: self.images.attempts, ..Images::default() }`, so a reopened thread never reuses an attempt number of an answer still on its way.
  - Desktop:
    - `imageMessage(projection, thread, image, offset, attempt)` puts `attempt` into every `image_page` and `image_missing`, and into the message it measures for the page room.
    - `missing(thread, image, offset, attempt)` likewise.
    - `phone-view.ts` passes `attempt` from the request.
  - Demo (`demo.rs`):
    - Every `ImagePage` and `ImageMissing` echoes the request's `attempt`.
    - `slow_ticks` becomes `slow: Option<(u32, u32)>`, holding the ticks left and the attempt. A new offset-0 request for the slow image stores its own attempt. The held page answers with the stored attempt.
  - Tests:
    - `tests/images.rs`: `requests()` returns `(ImageSource, u32 offset, u32 attempt)`, and `page_of` and the `ImageMissing` literals take an attempt. Update every assertion.
    - New steps in `images_load_in_order_page_by_page_and_fail_cleanly`, right after "a new snapshot arrives" and its request at offset 0 (attempt 2 of the attachment, after attempt 1):
      1. Deliver `ImageMissing` for the attachment with offset 0 and attempt 1. Expect the image still loading and no new request.
      2. Deliver a page for attempt 1 at offset 0. Expect no new request.
      3. Then the attempt-2 pages from offsets 0 and 48000 finish the image as today.
         Before the fix, step 1 fails the transfer.
    - The R1.4 step with offset 48000 stays, with attempt 1.
    - `phone-images.spec.ts`: send each request with its own attempt number (1, 2, 3, ...) and expect every `image_page` and `image_missing` to carry the attempt of its request.

- [x] R2.2 (NOTE, the accidental spec edit) The round 1 commit changed the inline-styles scenario in `specs/remote-client-core/spec.md`: the span `` ` and ` `` lost its spaces. I restored the approved text, and `git diff 55564545 -- openspec/changes/ios-transcript-cards-like-desktop/specs` is empty again. Commit that restore with R2.1, and change nothing else under `specs/`. The behaviour and `markdown_inline_styles` stay as they are.

- [x] R2.3 Commit the `openspec/` edits of this round (tasks.md, design.md and the restored spec line) with the fixes, and push. Local scenario checks stay waived; CI runs them.
