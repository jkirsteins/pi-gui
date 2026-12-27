Read `design.md` first. Write each scenario's test first and see it fail, then make it pass, then commit and push. Commit the OpenSpec change with the first scenario.

## 1. Shared core: the cache, the transcript switch and merge

- [x] 1.1 Add `crates/pi-client-core/src/thread_cache.rs` (`RECENT_THREADS`, `ThreadCache<T>` with `new`, `put`, `get`, `take`) and export it from `lib.rs`. Add unit tests in `crates/pi-client-core/tests/thread_cache.rs` for insert, replace, take and the drop of the oldest entry.
- [x] 1.2 In `transcript.rs` add `known`, `switch`, `known()` and `merge_page`, and set `known` in `replace_all`, `replace_from` and `splice`, as in design decision 2.
- [x] 1.3 In `drafts.rs` add `Drafts::keep_recent` (replacing `keep_only`), `DraftSync::recent`, the `source` parameter of `DraftSync::select`, `Awaiting`, and the `host_snapshot` rule, as in design decisions 3 and 5.
- [x] 1.4 In `testing/host.rs` add `RequestKind::Open`. In `testing/suite.rs` add to `Surface`: `fn loading(&self) -> bool`, `fn composer_text(&self) -> String`, and `fn host_store(&mut self, thread: &str, rows: &[&str], draft: &str)`, which sets what the host answers the next open of `thread` with, without pushing anything. `open` now makes a `RequestKind::Open` request; replying `Reply::Answer` to it makes the surface take the stored rows and draft as the host's answer. Existing cases that call `open` and then `host_rows` keep working.
- [x] 1.5 Add the suite cases `held_open_shows_the_cached_rows_and_draft`, `cold_open_shows_loading_and_keeps_typed_text` and `the_cache_keeps_the_ten_threads_viewed_before_the_open_one`, with the steps of their scenarios in `specs/thread-cache/spec.md`, to `suite.rs` and to `client_core_suite!`. Add their `suite_` names to `required` in `scripts/check-client-core-suite.mjs`.

## 2. Phone core

- [x] 2.1 `crates/pi-remote-core/tests/client_core.rs`: implement the new `Surface` methods. A `subscribe` sent by `open` becomes a `RequestKind::Open` request; a `subscribe` sent after a misfit change stays `FullTranscript`. `loading()` reads `view().thread.loading`; `composer_text()` reads `view().thread.composer.draft`.
- [x] 2.2 `mirror.rs`: `cache`, `open_thread` through `transcript.switch`, and `apply_snapshot` through `merge_page`, as in design decision 3. `app.rs`: `drafts.keep_recent` in `open_thread` and `CloseThread`. `view.rs`: `ThreadView.loading` and `ComposerView.draft`.
- [x] 2.3 Scenario "A resync keeps the older pages, and a page after a gap replaces the rows": add `snapshot_keeps_older_pages_and_replaces_rows_after_a_gap` to `crates/pi-remote-core/tests/mirror.rs`.
- [x] 2.4 Update `crates/pi-remote-core/tests/client_drafts.rs` to the modified drafts scenario in `specs/shared-client-core/spec.md`, and the phone mirror tests that expect a snapshot or an open to clear rows. `scripts/check-client-core-owner.mjs`: the drafts area requires `.drafts.keep_recent(` instead of `.drafts.keep_only(`.
- [x] 2.5 Run the three suite cases on the phone: `node scripts/check-cargo-test.mjs pi-remote-core client_core <name>` for each.

## 3. Window core

- [x] 3.1 `crates/pi-client-wasm/src/client.rs`: `DesktopClient<R, C>`, `records`, `remember_transcript`, `shown_transcript` and `Shown`, and the `source` parameter of `draft_select`, as in design decision 5. `patch_tokens` uses `DesktopClient<u32, ()>`.
- [x] 3.2 `crates/pi-client-wasm/src/lib.rs`: `ClientCore { client: DesktopClient<u32, JsValue> }`, the exports `draftSelect` (with `source`), `rememberTranscript`, `shownTranscript`, and the struct `ShownTranscript`.
- [x] 3.3 `crates/pi-client-wasm/tests/client_core.rs`: `DesktopClient<u32, Vec<String>>`; implement the new `Surface` methods. `open` calls `draft_select` with the source "pending-selection" and makes a `RequestKind::Open` request; the answer pushes the stored record through `remember_transcript` and `replace_record`, and calls `draft_select` and `draft_host_snapshot` with the stored draft, a new nonce and the source "selection", as main's answer does. `shown_rows` and `loading` read `shown_transcript`.
- [x] 3.4 Run the three suite cases on the window: `node scripts/check-cargo-test.mjs pi-client-wasm client_core <name>` for each, and `node scripts/check-client-core-suite.mjs`.

## 4. Desktop window and main

- [x] 4.1 `contracts/client-core.ts`, `contracts/desktop-state.ts`, `state-patches.ts`, `use-composer-draft-sync.ts`, `desktop-app-state.ts`, `App.tsx` and `composer-panel.tsx`, as in design decision 6.
- [x] 4.2 `WindowOwner.runSelectionAction` and its use for `pi-gui:select-session`, as in design decision 7.
- [x] 4.3 In `apps/desktop/tests/core/instant-thread-selection.spec.ts`, write the scenarios of `specs/thread-selection/spec.md` that this change adds or changes: "a slowed click on a viewed thread shows its cached transcript at once", "a slowed click on a thread that is not cached shows loading history and takes typing", "rapid thread clicks end on the last one without flipping back", "drafts show at once and take typing across a slowed switch", "a failed click back to the open thread restores its draft", "a thread click answers while a slow slash command runs". Delete "a slowed thread click switches at once and loads its history", "drafts stay with their own thread across a slowed switch" and "a click back to the open thread keeps the composer busy until main settles". Keep the other tests of the file as they are. Test titles are the scenario names in lower case.
  - Rows "inside the visible area of the transcript pane": the row's bounding box lies within the pane's, after the pane has `data-layout="settled"`.
  - The cold click: reload the window with `window.reload()` after Bravo was opened, wait for the workspace, then hold and click. "At once types" is `window.keyboard.type("typed")` right after the click, with no focus call.
  - The caret: read `document.activeElement === composer`, `composer.selectionStart` and `composer.selectionEnd` through `locator.evaluate` after the composer shows the merged text.
  - "/wait": a project extension written with `writeProjectExtension`, whose command handler awaits a 6 s `setTimeout`. Wait until the thread's commands list "wait" (as `extension-command-attachments.spec.ts` does) before sending it.
- [x] 4.4 Scenario "The last message stays in view after open, a full resend, a hide and show, and a reload": new file `apps/desktop/tests/core/thread-open-last-message.spec.ts`. Hide and show through `harness.electronApp.evaluate` on the window's `BrowserWindow`.
- [x] 4.5 `node scripts/check-client-core-owner.mjs` must pass. Lower the ratchet with `--write` only where counts went down; the diff of `scripts/client-core-ratchet.json` must hold only lower numbers.

## 5. Phone shell and the phone UI scenario

- [x] 5.1 `RootView.swift` and `ThreadScreen.swift`, as in design decision 4.
- [x] 5.2 `electron/main.ts` and `electron/remote/phone-view.ts`: `delayPhoneSubscribes` and `resyncPhone`, as in design decision 8.
- [x] 5.3 Scenario "The simulator app opens a thread from its cache and keeps the last message in view": a new test of that name in `apps/desktop/tests/production/ios-app.spec.ts` and `testOpensFromCacheAndKeepsTheLastMessage` in `apps/ios/PiUITests/DesktopE2ETests.swift`. "Inside the transcript's visible frame" means the frame of a static text containing the marker intersects the frame of `app.scrollViews["transcript"]`. The XCUITest never swipes the transcript. The desktop side waits for each phone message in its own transcript before it acts (as the existing ios-app tests do); the app waits for the row "Go", the title "Alpha resynced" and the banner "Online".
- [x] 5.4 Scenario "A notification tap while another thread is open shows the tapped thread with its own draft": a new test of that name in `apps/desktop/tests/production/ios-app.spec.ts` and `testNotificationTapSwitchesThreadInPlace` in `apps/ios/PiUITests/DesktopE2ETests+Notifications.swift`. Reuse the push file, the 5 s `simctl push` loop, `--runtime 26.3`, the permission tap and `tapBanner` of the existing notification test. "The thread screen stays pushed": after the tap, one `tapBack()` shows the thread list. Run it once with `.id(thread.id)` removed from `RootView.stack` and see it fail (the composer shows "bravo draft"), then put `.id` back.
- [x] 5.5 `node apps/ios/scripts/ios.mjs build`, `pnpm check:ios` and `node apps/ios/scripts/ios.mjs test` pass.

## 6. Close

- [x] 6.1 Run every scenario's `Verified by` command, `pnpm check`, `pnpm check:rust` and the desktop unit lane. Fix what fails.
- [x] 6.2 Review the diff for dead code (`Transcript::clear_rows` and `Transcript::open` if nothing calls them any more, `Drafts::keep_only`, the `loadingThread` prop), and remove it.
