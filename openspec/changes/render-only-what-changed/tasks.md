## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the names, signatures, texts and file paths. Use them as written.
- [ ] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Measure before (Decisions 4 and 5)

Do this section before you change `ffi.rs`, `view.rs`, `app.rs`, `mirror.rs` or any Swift file.

- [ ] 1.1 Write `crates/pi-remote-core/tests/view_cost.rs` (Decision 4, Rust part). Run `cargo test --release -p pi-remote-core --test view_cost -- --nocapture` and see it pass.
- [ ] 1.2 Write `apps/ios/tools/view-cost` and the `view-cost` subcommand in `apps/ios/scripts/ios.mjs` (Decision 4). Run the scenario's `Verified by` command from `specs/streaming-cost/spec.md` and see it pass. Keep its output: these are the "Before" numbers.
- [ ] 1.3 Write `apps/desktop/tests/unit/transcript-stream-cost.spec.ts` (Decision 5). Run its scenario's `Verified by` command and see it pass. Keep its output.

## 2. No render when nothing changed (Decision 1)

- [ ] 2.1 In `crates/pi-remote-core/tests/ffi.rs`, write `an_event_that_changes_nothing_visible_requests_no_render` from its scenario in `specs/remote-client-core/spec.md`. Use the existing `connecting`, `update`, `resolve` and `view` helpers. See it fail.
- [ ] 2.2 Implement Decision 1 in `crates/pi-remote-core/src/ffi.rs`. Run the scenario's `Verified by` command and the whole `ffi` test target.

## 3. Drop the duplicate entries (Decision 2)

- [ ] 3.1 In `crates/pi-remote-core/tests/items.rs`, extend `consecutive_tool_entries_fold_into_one_group` to the modified scenario: replace the check of `entries` with `first_index == Some(10)` and `serde_json::to_value(&thread_view)` having no key `entries`. `serde_json` is already a dependency of `pi-remote-core`, so the test can use it. See it fail to compile or fail.
- [ ] 3.2 Implement Decision 2 in `view.rs`, `app.rs` and `mirror.rs`, and change `apps/ios/Pi/Views/ThreadScreen.swift:232` to `.id(thread.firstIndex)`. Update every core test that reads `thread.entries` (`mirror.rs`, `reconnect.rs`, `merge_queue.rs`, `versions.rs`, `pairing.rs`, `connection.rs`, `items.rs`) to read `items` or `first_index`, keeping each test's meaning. Run the scenario's `Verified by` command, then `pnpm check:rust`.

## 4. Decode off the main thread (Decision 3)

- [ ] 4.1 Add `- path: Pi/Shell/ViewPublisher.swift` to the `PiUITests` sources in `apps/ios/project.yml`. Write `apps/ios/PiUITests/ViewPublisherTests.swift` (class `ViewPublisherTests`, `@MainActor`) from its scenario in `specs/ios-app/spec.md`. Record the main-thread flag from the decode closure through a small lock-guarded class in the test file. Write an empty `ViewPublisher` with the signatures of Decision 3 so it compiles, and see the test fail.
- [ ] 4.2 Implement `ViewPublisher` of Decision 3. Run the scenario's `Verified by` command.
- [ ] 4.3 Write `apps/ios/scripts/core-shell-publish.test.mjs` (Decision 3) from the scenario "CoreShell routes its own events and the core's answers to the right origin", and add it to `test:guards` in the root `package.json`. See it fail on today's `CoreShell.swift`.
- [ ] 4.4 Implement the `CoreShell` changes of Decision 3. Run both ios-app scenarios' `Verified by` commands, then `pnpm check:ios`.

## 5. Record the numbers (Decision 6)

- [ ] 5.1 Write `scripts/streaming-cost.test.mjs` and add it to `test:guards` in the root `package.json`. See it fail while `docs/streaming-cost.md` is missing.
- [ ] 5.2 Run `node apps/ios/scripts/ios.mjs view-cost` again for the "After" numbers. Write `docs/streaming-cost.md` with the "Before" numbers of 1.2, the "After" numbers, and the desktop numbers of 1.3. Run the scenario's `Verified by` command. Copy the two tables into a section `## Results` at the end of this change's `design.md`.

## 6. Close

- [ ] 6.1 Run every scenario's `Verified by` command, `pnpm check:rust`, `pnpm check:ios` and `pnpm check`. Review the diff for unused code, such as a leftover `publishView`, `EntryView` or `entries_view`.
