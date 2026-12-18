## Tasks

Write each test first and see it fail before the code that makes it pass. Every test name below is the one in its scenario's `Verified by` line. Decisions are in design.md, numbered. Commit this change's `openspec/` files with the first scenario. Scenario checks are focused tests only: cargo tests, desktop unit tests and the two iOS tests, each run alone with `ios.mjs test --only`, which reuses the worktree's one simulator. Never run the whole PiUITests or DesktopE2ETests suite, no Electron e2e test and no live relay. After one build, add `--no-build` to later `ios.mjs test` runs when only test files changed.

## 0. Base

- [x] 0.1 Merge `origin/jk` into this branch (no rebase), then run `pnpm install`.

## 1. Protocol (decisions 1 and 2)

- [x] 1.1 Update `overlapping_ranges_agree_on_the_highest_common_version` in `crates/pi-remote-protocol/tests/versions.rs` to its new scenario (crate range 1 to 3, third desktop 1 to 2).
- [x] 1.2 Write `upload_messages_have_the_documented_json_and_the_largest_chunk_fits_one_frame` in a new `crates/pi-remote-protocol/tests/uploads.rs`.
- [x] 1.3 Add `UploadKind`, the four `Message` variants, `attachments` on `Send`, `Steer` and `Queue`, the four constants and the range 1 to 3. Export the new names. Fix every `ThreadAction` literal and pattern in the workspace. Regenerate the committed TypeScript and Swift, and extend `generated_types_match_the_rust_envelope`.
- [x] 1.4 Update `crates/pi-remote-protocol/README.md` (`### Projection`) and `PROJECTION_NAMES` in `tests/readme.rs` as decision 1 says.

## 2. Desktop (decisions 3 to 6)

- [x] 2.1 Write "uploads are put back together and checked like the composer, and an invalid one leaves nothing" in a new `apps/desktop/tests/unit/phone-uploads.spec.ts` (decision 9).
- [x] 2.2 Write `apps/desktop/electron/remote/phone-uploads.ts`: the receiving part of decision 3.
- [x] 2.3 Write "phone files land in the thread's folder with safe, unique names only when the message is sent" in the same spec file, then `take`, `safeUploadName`, `threadFolderName` and `dispose` (decisions 3 and 5).
- [x] 2.4 Write "a phone message with attachments takes the window's path" in `apps/desktop/tests/unit/phone-commands.spec.ts` (decision 9). Then change `expectPhoneCommand`, `handlePhoneCommand`, `PhoneCommandHost`, add `phoneSubmitOptions`, and change `AppStore.submitPhoneMessage` (decision 6). The existing test "phone commands are checked and an invalid one changes nothing" must keep passing; update its fake `submit` to the new signature.
- [x] 2.5 Add `imageBufferSize` (decision 4). Wire `PhoneUploads` into `PhoneView`, `phone-fake-host.ts` and `main.ts` (decision 6). The other tests in `tests/unit/phone-*.spec.ts` must keep passing.

## 3. Core (decisions 7 and 8)

- [x] 3.1 Write `attachments_are_added_shown_removed_and_refused` in a new `crates/pi-remote-core/tests/uploads.rs`, then add `AttachKind`, `Attach`, `RemoveAttachment`, the view fields and the drafts of decision 7.
- [x] 3.2 Write `attachments_upload_in_order_with_progress_and_then_the_message_is_sent`, then implement the outgoing send of decision 8: start, ticks, acks, results, the command, the allowed rules and the view.
- [x] 3.3 Write `a_25_mb_upload_stays_under_the_relay_rate_limit_also_when_acknowledgements_stall` (decision 9), then hold image requests during a send.
- [x] 3.4 Write `a_refused_or_interrupted_upload_sends_nothing_and_gives_the_attachments_back`, then implement `fail_upload` and the `session_end` hook.
- [x] 3.5 Regenerate the Swift types of the core (the `typegen` test must pass). The existing core tests must keep passing.

## 4. iOS (decisions 10 and 11)

- [x] 4.1 Add `Pi/Shell/AttachmentReader.swift` to the `PiUITests` sources in `project.yml`, write `testPicksBecomeAttachmentsTheDesktopAccepts` in a new `PiUITests/AttachmentReaderTests.swift`, then write `AttachmentReader`.
- [x] 4.2 Write `testComposerShowsAttachmentsAndUploadProgress` in `PiUITests/DemoTests+Composer.swift`, then add the seam values, `ComposerAttachments.swift`, the attach menu with the pickers, the progress line and the camera usage text.
- [x] 4.3 Run `pnpm check:ios` and `node apps/ios/scripts/ios.mjs build`; both must pass.

## 5. Finish

- [x] 5.1 Run every scenario's `Verified by` command, `cargo test --locked -p pi-remote-protocol -p pi-remote-core`, `pnpm typecheck`, `pnpm lint` and `pnpm format:check`.
- [x] 5.2 Review the diff for unused code and duplicate paths, as the repository's AGENTS.md asks.

## Review fix round 1

Write each test change first and see it fail before the code change. Commit the spec and design edits of this round (the `remote-client-core` delta and design.md decisions 7 and 10) with R1.1.

- [x] R1.1 (finding 1, accepted under rule 2: a photo download or file read that is still running when the user opens thread U sends a threadless `Attach`, and the core adds it to U's composer, so a pick made in T can be sent to U.) Fix: the event names its thread.
  - Test first: in `crates/pi-remote-core/tests/uploads.rs`, `attachments_are_added_shown_removed_and_refused`, pass `thread: T` in every `Event::Attach`. After the step that opens thread U, send `Event::Attach { thread: T, kind: AttachKind::Image, name: "late.png", bytes: vec![1; 10] }` and assert that U's `composer.attachments` is empty and `shell.images.len()` did not change. Before the fix the core adds "late.png" to U's list and sends a `draft:` image effect, so the test fails.
  - `crates/pi-remote-core/src/effects.rs`: `Event::Attach` becomes `Attach { thread: String, kind: AttachKind, name: String, bytes: Vec<u8> }`, with the doc comment "The thread the pick was made in" on `thread`.
  - `crates/pi-remote-core/src/app.rs`: `Event::Attach { thread, kind, name, bytes } => self.attach(&thread, kind, name, bytes)`.
  - `crates/pi-remote-core/src/uploads.rs`: `attach(&mut self, thread: &str, kind, name, bytes)` returns `Command::done()` first when `self.mirror.open.as_deref() != Some(thread)`; the rest stays.
  - iOS: `ComposerBar` gets `let thread: String`. `ThreadScreen.swift` passes `thread: thread.id`. `AttachMenu` gets `let thread: String`. In `.onChange(of: photos)`, the `.fileImporter` completion and the `CameraPicker` closure, copy `let thread = thread` before the work starts and pass it down: `addPhotos(_:thread:)`, `addFiles(_:thread:)` and `add(_:thread:)`, which sends `.attach(thread: thread, kind: ..., name: ..., bytes: ...)`. Fix every other `.attach(` call the compiler names.
  - Checks: `node scripts/check-cargo-test.mjs pi-remote-core uploads attachments_are_added_shown_removed_and_refused`, the other three `uploads` core tests, `pnpm check:ios` and `node apps/ios/scripts/ios.mjs build`.

- [x] R1.2 (finding 2, accepted under rule 1: the reviewer reproduced it. With `writeFile` paused after the file appears and before it resolves, `.incoming` still holds the file after `await dispose()`. That breaks scenario "phone files land in the thread's folder ...", whose last step says `.incoming` holds no file after dispose.) Fix: `dispose()` waits for every completion in flight.
  - `apps/desktop/electron/remote/phone-uploads.ts`: add the option `readonly writeFile?: (file: string, bytes: Buffer) => Promise<void>` to `PhoneUploadsOptions`, default `(file, bytes) => fs.writeFile(file, bytes, { flag: "wx" })`, and use it in `complete()` in place of the direct `fs.writeFile` call. Add `private readonly completions = new Set<Promise<void>>()` and `private track(receiving: Receiving): void { const done: Promise<void> = this.complete(receiving).catch(ignore).finally(() => { this.completions.delete(done); }); this.completions.add(done); }`. Replace both `this.complete(receiving).catch(ignore)` calls (in `start` for size 0 and in `chunk`) with `this.track(receiving)`. In `dispose()`, after `this.receiving = undefined`, add `await Promise.all([...this.completions]);` before the held files are discarded. `complete()` already deletes its file when it sees `disposed` after the write, so once the wait ends the file is gone.
  - New test in `apps/desktop/tests/unit/phone-uploads.spec.ts`: "dispose waits for a file that is still being written". Make a `PhoneUploads` on a temporary root whose `writeFile` writes the file with the flag `"wx"` and then waits on a gate promise. Start and send one chunk of the file upload "c1-0" ("a.txt", 3 bytes). Poll `.incoming` until it holds one file; the gate holds the write, so this always happens. Then `let settled = false; const done = uploads.dispose().then(() => { settled = true; }); await new Promise((resolve) => setImmediate(resolve)); expect(settled).toBe(false);`. Open the gate, `await done`, and expect `.incoming` to be empty. Before the fix `dispose()` resolves within microtasks, so `settled` is true and the test fails. This is a regression test and belongs to no scenario.
  - In the scenario test "phone files land in the thread's folder ...", replace the polling loop after the `c3-0` chunk with `await answered("c3-0")`, so the step disposes after the upload completed, as the scenario says.
  - Checks: both phone-uploads tests and the new one: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-uploads.spec.ts`.

- [x] R1.3 (finding 5, accepted under rule 3: the review bar covers every refusal of a command's attachments. Scenario "a phone message with attachments takes the window's path" lists "an upload of another command". The test starts `c5` before it uses `c4-0`, which evicts `c4-0`, so the case checks a missing id. With the ownership comparison removed from `PhoneUploads.take`, the test still passed.) Fix the test only.
  - `apps/desktop/tests/unit/phone-commands.spec.ts`, in "a phone message with attachments takes the window's path": upload `c4-0` and then run the commands `i1` and `i2` at once, while `c4-0` is still held for command `c4`. Only then upload `c5-0` and run `i3`, `i4` and `i5`. Keep the assertions as they are. With the ownership check removed, `take("i2", "ws:idle", ["c4-0"])` returns `c4-0`, the driver gets a call, and the final `toHaveLength(callCount)` fails. No product change.
  - Check: the scenario's `Verified by` command.

- [x] R1.4 (finding 6, accepted under rule 3: the review bar covers reassembly on the desktop. Scenario "uploads are put back together and checked like the composer ..." checks only acks and the result, so a mutation that zeroed every chunk after the first still passed.) Fix the test only.
  - `apps/desktop/tests/unit/phone-uploads.spec.ts`: `png(size, marked)` fills the bytes after the signature with `(index * 31 + 7) % 251` in place of the constant `0x11`, keeping the marked byte 20 as it is. In "uploads are put back together ...", right after the `c1-0` result is checked, `const taken = await uploads.take("c1", "ws:idle", ["c1-0"])`, assert it has `attachments`, and assert `Buffer.from(taken.attachments[0].data, "base64")` equals `png(960000)` and `taken.attachments[0].mimeType` is "image/png". Later uploads that use command `c1` start with no held upload, so the rest of the test does not change. With the reviewer's mutation, the bytes differ and the assertion fails. No product change.
  - Check: the scenario's `Verified by` command.

Refuted:

- Finding 3 (`phone-view.ts:187`, a v1 or v2 session sending upload frames). Closest rule: rule 2. It lacks a reachable trigger and a material consequence. A phone that negotiates version 1 or 2 is built with a protocol crate whose `Message` has no upload variants, so it cannot encode one. Our phone sends uploads only when `session_version() >= UPLOADS_SINCE_VERSION` (`crates/pi-remote-core/src/uploads.rs:130-136`). The version rule is a sender rule in the contract and the README ("A sender checks `Session::version()` before it sends one", `crates/pi-remote-protocol/README.md:63`; the `remote-protocol` requirement says a peer "SHALL send ... only on version 3"). The version 2 `image_request` is also answered without a version check (`phone-view.ts`, `case "image_request"`). A paired device that negotiates version 2 on purpose and then sends upload frames gets nothing it could not get by negotiating version 3: it already holds the pairing key and can send commands. So it is no security problem (rule 4).
- Finding 4 (`phone-uploads.ts:134`, a second start for a completed upload id of the same command). Closest rule: rule 2. It lacks a reachable trigger. The phone makes every upload id as `<command>-<index>` (`uploads.rs:39-41`) and takes a new command id for every send (`uploads.rs:175-179`). It never starts an upload again: a refused or interrupted upload ends the send (`fail_upload`), and the next send gets a new command id. After an app restart the counter starts again at `c1`, but that is a new connection and a new `PhoneView`, whose `PhoneUploads` holds nothing. Only a peer that breaks the protocol could send it, and that peer gains nothing (see finding 3).
