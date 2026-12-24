## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Check that `SUPPORTED_VERSIONS` in `crates/pi-remote-protocol/src/lib.rs` still has `max: 9` and that `ARCHIVE_SINCE_VERSION` is 9. If `max` is 10 or higher, stop and tell the lead: the version numbers of design.md, decision 2 must move up first.
- [x] 0.2 Read `design.md` first. It has the names, fields, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.
- [x] 0.4 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.5 Testing rule: run only focused checks: the `Verified by` commands, and the cargo tests, desktop unit tests and focused iOS UI tests (`--only`) named here. Never run a whole iOS suite. A cold first iOS run can fail once with "Lost connection to the application"; run it again.

## 1. Protocol (decision 2)

- [x] 1.1 Write `backlog_messages_have_the_documented_json` in the new `crates/pi-remote-protocol/tests/backlog.rs` and update `overlapping_ranges_agree_on_the_highest_common_version` in `tests/versions.rs`, both from `specs/remote-protocol/spec.md`. See them fail.
- [x] 1.2 Implement decision 2 in `src/envelope.rs` and `src/lib.rs`. Fix every exhaustive `match` on `Message` in the workspace (`cargo build --workspace --tests` lists them). Regenerate the bindings. Update `README.md`, the `readme` test's name list and the needle list of `tests/generated.rs`. Run both `Verified by` commands of `specs/remote-protocol/spec.md`, the disjoint-ranges one, `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope`, `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model` and `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_states_the_compatibility_policy_and_the_supported_range`.

## 2. Desktop (decision 3)

- [x] 2.1 Move `backlog-view-model.ts` to `apps/desktop/contracts/` with `git mv`, move the filter choice helpers of `backlog-view.tsx` into it, and fix the importers (decision 3). Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/backlog-viewer.spec.ts` (the desktop filter menu and chips must behave as before), `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts apps/desktop/tests/unit/backlog-prefs.spec.ts`, `pnpm --dir apps/desktop exec tsc -p tsconfig.json --noEmit` and `pnpm check:architecture`.
- [x] 2.2 Add the fake backlog to `apps/desktop/tests/unit/phone-fake-host.ts`. Write the three tests of the first requirement and the test of the second requirement of `specs/desktop-remote-api/spec.md` in the new `apps/desktop/tests/unit/phone-backlog.spec.ts`. See them fail.
- [x] 2.3 Implement decision 3 in the new `phone-backlog.ts`, `phone-view.ts` and `main.ts`. Run the four `Verified by` commands of `specs/desktop-remote-api/spec.md`, the whole `phone-view.spec.ts`, `pnpm --dir apps/desktop exec tsc -p tsconfig.electron.json --noEmit` and `pnpm check:architecture`.

## 3. Parity fixture (decision 7)

- [x] 3.1 Write the hand-written part of `crates/pi-remote-core/tests/fixtures/backlog-view.json` (statuses, summaries and cases, with every item design.md, decision 7 asks for) and the desktop test `the phone backlog fixture matches the desktop backlog view model` in the new `apps/desktop/tests/unit/backlog-phone-parity.spec.ts`. See it fail on the missing `generated` part. Then run it once with `PI_UPDATE_BACKLOG_FIXTURE=1` and once without; the second run passes.

## 4. Phone core (decisions 4, 5, 6 and 9)

- [x] 4.1 Write `backlog_view_matches_the_desktop_fixture`, `the_backlog_watches_the_shown_project_and_shows_only_complete_lists` and `the_open_task_is_asked_for_after_each_list_and_shows_every_section` in the new `crates/pi-remote-core/tests/backlog.rs`, on the helpers of `tests/common` that `tests/thread_model.rs` uses. See them fail.
- [x] 4.2 Implement decisions 4, 5 and 6 in the new `backlog.rs` and `backlog_view.rs`, and in `markdown.rs`, `view.rs`, `effects.rs`, `app.rs`, `connection.rs` and `lib.rs`. Implement the demo backlog of decision 9 in `demo.rs`. Regenerate the core's Swift types the way `crates/pi-remote-core/tests/typegen.rs` says. Run the three `Verified by` commands of `specs/remote-client-core/spec.md` and `cargo test -p pi-remote-core`.

## 5. iOS (decisions 8 and 10)

- [x] 5.1 Write `testBacklogListControls` and `testThreadTaskOpensItsDetail` in the new `apps/ios/PiUITests/DemoTests+Backlog.swift` from `specs/ios-app/spec.md`. Read the row order with `app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'backlog-row-' AND NOT identifier ENDSWITH '-blocked'"))`, ordered by `frame.minY`. Check that something does not show with a typed query and `waitForNonExistence` or `exists` after a wait (for example `app.navigationBars.buttons["BackButton"]`), never with `app.element(...)`; design.md, "Thread row spike" says why.
- [x] 5.2 Implement decision 8 in `ThreadListView.swift`, `ThreadRowView.swift` and the new `BacklogSheet.swift` and `BacklogDetailScreen.swift`. Run both `Verified by` commands of `specs/ios-app/spec.md`, `--only PiUITests/DemoTests/testThreadListMirrorsTheSidebar`, `--only PiUITests/DemoTests/testThreadRowsArchiveBySwipeAndLongPress` (it swipes rows that now have the trailing task button), `--only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip` and `--only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`, because the thread row changed. Both must pass with no exception (after task 5.3).
- [x] 5.3 Fix the composer menus (design.md, decision 11): in `apps/ios/Pi/Views/ComposerBar.swift`, add `.minTouchTarget()` to the `chip(...)` label of the model `Menu` and of the thinking `Menu`. Run `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap` first, before the fix, and see it fail on `composer-model` and `composer-thinking`; then after it, and see it pass. Also run `--only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip` and `--only PiUITests/DemoTests/testComposerPicksModelAndThinking`.
- [x] 5.4 Run `node apps/ios/scripts/ios.mjs lint`.

## 6. Finish

- [x] 6.1 Run every `Verified by` command of this change once more. Review the diff for leftovers and duplicate paths. Push.
