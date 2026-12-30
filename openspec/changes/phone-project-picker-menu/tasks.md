## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once. Read `design.md` and use its names. Open a draft pull request with `--base jk` at the first push. Commit and push after every group.

## 1. The core

- [x] 1.1 In `crates/pi-remote-core/tests/new_thread.rs`, write `the_new_thread_sheet_lists_recent_projects_first_and_keeps_its_order` from its scenario. See it fail.
- [x] 1.2 Implement Decisions 1 and 2 in `app.rs`, `header.rs` and `view.rs`. Run `node scripts/check-cargo-test.mjs pi-remote-core new_thread the_new_thread_sheet_lists_recent_projects_first_and_keeps_its_order`.
- [x] 1.3 Run `node scripts/check-cargo-test.mjs pi-remote-core project_header plus_chooses_its_project_for_the_new_thread_sheet` and `cargo test --locked -p pi-remote-core`. No existing test may need a change.

## 2. The sheet

- [x] 2.1 Extend `crates/pi-remote-node/examples/fake_desktop.rs` as Decision 4 says. The present `FakeDesktopTests` must pass unchanged.
- [x] 2.2 In `apps/ios/PiUITests/FakeDesktopTests.swift`, write `testTheProjectMenuPicksAProjectAndOpensNewProject` and `testTheProjectMenuIsOnePlainListWithThreeProjects` from their scenarios. Find project entries by label. Compare the labels of all buttons and titles in the menu, sorted by vertical position, with the full expected list. See both fail.
- [x] 2.3 Implement Decision 3 in `NewThreadSheet.swift` and `Theme.swift`. Keep `Theme.Icon.chosen`; the New project form uses it. Run `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testTheProjectMenuPicksAProjectAndOpensNewProject` and `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testTheProjectMenuIsOnePlainListWithThreeProjects`.
- [x] 2.4 Update `apps/ios/scripts/new-project-sheet.test.mjs` to its changed scenario: the entry no longer needs the accent color or a place after a `ForEach`. Run `node apps/ios/scripts/ios.mjs build && node --test --test-name-pattern "new project sheet" apps/ios/scripts/new-project-sheet.test.mjs`.
- [x] 2.5 Look at a simulator screenshot of the sheet and of the open menu, in light and dark, and put them in the pull request.

## 3. Finish

- [x] 3.1 Run every command under Scenario checks, `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests`, `pnpm check`, `pnpm check:ios` and `pnpm check:rust`. Review the diff for unused code. Commit and push.

## Review fix round 1

All six findings are accepted. Every fix below was tried in a clone at e43398357.

- [x] R1.1 `app.rs:519`, order of later projects, and `NewThreadSheet.swift:267`, icon of a later project: add `follow_new_thread_projects()` as Decisions 1 and 2 say. Call it at the end of `open_new_thread`, in the `StateSnapshot` arm of `handle_message`, and in `on_change` when no resync is needed. `new_thread_order` becomes an `Option`.
- [x] R1.2 `app.rs:520`, titles with 3 projects: `new_thread_view()` gives 0 recent when 3 projects or fewer are shown now. `open_new_thread` stores the plain count.
- [x] R1.3 Extend `the_new_thread_sheet_lists_recent_projects_first_and_keeps_its_order` with the new steps of its scenario. See them fail before R1.1 and R1.2. Deliver the icon of P6 first, so the request for P7 can go out. Run `cargo test --locked -p pi-remote-core`.
- [x] R1.4 `NewThreadSheet.swift:263`, project change during a pending start: add `.disabled(newThread.pending)` to `projectMenu`. In `fake_desktop.rs`, wait 5 seconds before the answer to `StartThread`. In `testTheProjectMenuPicksAProjectAndOpensNewProject`, after Send, wait for `new-thread-pending` and check that the row is not enabled.
- [x] R1.5 `new-project-sheet.test.mjs:33`, commented-out send: remove `//` and `/* */` comments from the sources before the check. Add a mutation that comments out `core.send(.openNewProject)` and must fail.
- [x] R1.6 `FakeDesktopTests.swift:141,188`, visible name: in both menu tests, compare the labels of `row.staticTexts` with exactly the expected name, next to the accessibility value: Project and Gamma in the first test, Beta in the second. See both fail with "Wrong project" as the visible text.
- [x] R1.7 Run every command under Scenario checks, `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests`, `pnpm check`, `pnpm check:ios` and `pnpm check:rust`. Commit and push.

## Review fix round 2

The finding is accepted under rule 3: the scenario says the check ignores comments, and Swift block comments nest. Both fixes below were tried in a clone at c6a88f977. R2.1 closes every form of comment in the source check. R2.2 proves that the send really runs, which no source check can.

- [x] R2.1 `apps/ios/scripts/new-project-sheet.test.mjs`: replace the one-line `withoutComments` with a function that reads the source from start to end. Outside a comment it keeps strings whole, drops `//` to the end of the line, and starts a block at `/*`. In a block it counts `/*` up and `*/` down and drops everything. Replace the one mutation of the send with a loop over `// $&`, `/* $& */` and `/* outer /* nested */ $& */`; each must fail the check. See the nested one pass the check before the change of `withoutComments`.
- [x] R2.2 `crates/pi-remote-node/examples/fake_desktop.rs`: answer `NewProjectOptionsRequest` with `NewProjectOptions` and one folder, `/projects`. In `testTheProjectMenuPicksAProjectAndOpensNewProject`, after the form opens and before Back, wait for the element `new-project-folder-/projects`. See it fail with the send commented out in `NewThreadSheet.swift`, then restore that file.
- [ ] R2.3 Run every command under Scenario checks, `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests`, `pnpm check`, `pnpm check:ios` and `pnpm check:rust`. Commit and push.

## Scenario checks

### remote-client-core

#### The New thread sheet lists recent projects first

- Recent projects come first and stay still while the sheet is open: `node scripts/check-cargo-test.mjs pi-remote-core new_thread the_new_thread_sheet_lists_recent_projects_first_and_keeps_its_order`

#### "+" opens the New thread sheet with its project chosen

- "+" chooses its project for the New thread sheet: `node scripts/check-cargo-test.mjs pi-remote-core project_header plus_chooses_its_project_for_the_new_thread_sheet`

### ios-app

#### The New thread sheet picks the project from a menu

- The user picks a project in the menu and starts a thread in it: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testTheProjectMenuPicksAProjectAndOpensNewProject`
- With three projects the menu is one plain list: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testTheProjectMenuIsOnePlainListWithThreeProjects`

#### The New thread sheet has a New project row that opens the New project form

- The sheet's source has the New project row and the form wired to the core: `node apps/ios/scripts/ios.mjs build && node --test --test-name-pattern "new project sheet" apps/ios/scripts/new-project-sheet.test.mjs`
