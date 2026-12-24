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

## Review fix round 1

- [x] R1.1 (finding 1, accepted, rule 1: demonstrated defect) A reconnect from version 10 to version 9 leaves the backlog open, and a pick then sends `backlog_watch` on the version 9 session. Fix in `crates/pi-remote-core/src/backlog.rs`:
  - `send_backlog`: first line `if !self.offers_backlog() { return Command::done(); }`, then the existing `transmit`.
  - `rewatch_backlog`: when `self.peer_version < Some(BACKLOG_SINCE_VERSION)`, set `self.backlog = None` and return `Vec::new()`. Keep the rest as it is. `connection.rs` sets `peer_version` (line 477) before it calls `rewatch_backlog` (line 518), so the new version is known there.
  - Test: change the end of `the_backlog_watches_the_shown_project_and_shows_only_complete_lists` in `crates/pi-remote-core/tests/backlog.rs` to the reworded steps of `specs/remote-client-core/spec.md`: after `desktop.versions = VersionRange { min: 1, max: 9 }` and `reconnect`, assert `!shell.view().backlog_available` and `shell.view().backlog.is_none()` before any event; then send `PickBacklogProject` P1, `OpenBacklogTask` for P1 "TASK-1", `CloseBacklog` and `OpenBacklog`, and assert that `desktop.read(&shell)` has no message whose type starts with `backlog_` and that the view has no backlog. Run it before the fix and see it fail at the first `backlog.is_none()`.
  - Commit the spec edit in `specs/remote-client-core/spec.md` with this fix.
- [x] R1.2 (finding 2, accepted, rule 1: demonstrated defect) Two reads of the same task overlap, and the older answer is sent last and replaces the newer text on the phone. Fix in `apps/desktop/electron/remote/phone-backlog.ts`, `PhoneBacklog`:
  - Add `private taskToken = 0;`.
  - In `task(raw)`, right after the two shape checks, `const token = ++this.taskToken;`. Replace the last line with `if (!this.disposed && token === this.taskToken) this.send(message);`.
  - No change in the core.
  - Test: `a slower earlier task read never replaces a later one` in `apps/desktop/tests/unit/phone-backlog.spec.ts`. W1 has a backlog. Replace `host.backlog.getTask` with a function that pushes its resolver onto a list and returns that promise. Send two `backlog_task_request` for W1 "TASK-1". Resolve the second with a detail whose description is "new" and flush; resolve the first with "old" and flush. Expect exactly one `backlog_task_detail`, with the description "new". Before the fix it sends two, the last with "old".
- [x] R1.3 (finding 3, accepted, rule 1: demonstrated defect) A task whose page alone is over `MAX_PLAINTEXT_BYTES` is sent anyway, and the bridge drops it, so the list never completes. Fix in `phone-backlog.ts`:
  - Add `export const LIST_TASK_TOO_LARGE = "A task is too large to show on the phone.";`.
  - Add `function fitTask(task: BacklogTask, page: (task: BacklogTask) => Message): BacklogTask | undefined`. While `messageBytes(page(task)) > MAX_PLAINTEXT_BYTES`: among `title`, `status`, `priority`, `task_type`, `milestone`, `parent`, every label and every dependency, take the longest by UTF-8 bytes. If it is `SHORT_TEXT_BYTES` or shorter, return `undefined`. Else replace it with `halve(it)`. The `id` is never cut. Work on a copy, so the caller's task does not change.
  - In `backlogListMessages`, after `phoneBacklogTasks`, map each task through `fitTask` with `page = (t) => listMessage({ project, revision, start: 0, total, statuses, tasks: [t] })`. When one gives `undefined`, return one `backlog_list` with `start` 0, `total` 0, the statuses and the problem `cli_error` `LIST_TASK_TOO_LARGE`. Then page as today.
  - Test: `a task too large for one page is cut to fit` in `phone-backlog.spec.ts`. Call `backlogListMessages("W1", 1, { statuses: ["To Do", "Done"], tasks })` with tasks parsed by `parseTaskList` from `TASK-1` with a title of 66000 "x" and `TASK-2` "Two". Expect every page to be at most `MAX_PLAINTEXT_BYTES` bytes, `total` 2, TASK-1's title to start with "x" and end with " [trimmed]", its id "TASK-1", and TASK-2's title "Two". Before the fix the first page is 66187 bytes.
- [x] R1.4 (finding 4, accepted, rule 1: demonstrated defect) The `backlog_projects` reply has no size limit; with many long names the bridge drops it, and the phone stays on "Loading tasks...". Fix in `phone-backlog.ts`, `projects()`: build the projects in order and add each one only while the message with it is at most `MAX_PLAINTEXT_BYTES` bytes; stop at the first that does not fit.
  - Test: `the projects reply fits one message` in `phone-backlog.spec.ts`. The fake has 400 repositories `W0` to `W399`, each with a backlog and a name of 120 times U+1F680. Expect one `backlog_projects` of at most `MAX_PLAINTEXT_BYTES` bytes whose projects are `W0`, `W1`, ... in order, at least one and fewer than 400. Before the fix it is 201542 bytes.
- [x] R1.5 Run the `Verified by` commands of `specs/desktop-remote-api/spec.md` and `specs/remote-client-core/spec.md`, the whole `phone-backlog.spec.ts`, `cargo test -p pi-remote-core`, `pnpm --dir apps/desktop exec tsc -p tsconfig.electron.json --noEmit` and `pnpm check:architecture`. Push.

Refuted: none.

## Review fix round 2

- [x] R2.1 (finding 3 kept open, accepted, rule 1: demonstrated defect) `node /tmp/pi-pr242-rust.xLFXql/review-page-boundaries.mjs` (run from the worktree) gives a 65520-byte page at `start` 10 and a 66184-byte problem page. `fitTask` sizes every task with `start: 0`, the page loop lets a page's first task through unchecked, and the problem pages copy the unbounded `statuses`. Replace them with one sizing rule in `apps/desktop/electron/remote/phone-backlog.ts`. Every field of a page is bounded first, the tasks are cut against the largest header any page of the list can have, and pages are filled by exact size:
  1. Bounded header. Add the constants `ID_MAX_BYTES = 256`, `STATUSES_MAX_BYTES = 8192` and `PROBLEM_MAX_BYTES = 8192`, and `STATUSES_TOO_LONG = "The backlog's statuses are too long to show on the phone."`. A byte count here is always `utf8Bytes(JSON.stringify(value))`, so JSON escapes are counted.
     - `watch(raw)` and `task(raw)` ignore a request (no answer) whose `project`, or `task`, is over `ID_MAX_BYTES`. Today's checks stay.
     - `problem(kind, message)` cuts `message` with `halve` until it is at most `PROBLEM_MAX_BYTES`. Every problem, of a list or of a detail, goes through it, including `thrown` and `resultProblem`.
     - A problem page never carries `statuses` or `tasks`. Build every problem page with one helper, `problemPage(project, revision, found): Message` (`start` 0, `total` 0, `problem`), and use it in `sendProblem` and in `backlogListMessages`.
  2. In `backlogListMessages`: when the statuses are over `STATUSES_MAX_BYTES`, return `[problemPage(project, revision, problem(CliError, STATUSES_TOO_LONG))]`.
  3. Compute the largest header once: `header = messageBytes(listMessage({ project, revision, start: total, total, statuses, tasks: [] }))`. Every page has `0 <= start <= total`, and an integer has no more digits than a larger one, so no page's header is bigger. Each task may then take `budget = MAX_PLAINTEXT_BYTES - header` bytes.
  4. `fitTask(task, budget)`: the same halving loop as today, but its test is `utf8Bytes(JSON.stringify(copy)) <= budget` instead of a `start: 0` page. When it gives `undefined`, return `[problemPage(project, revision, problem(CliError, LIST_TASK_TOO_LARGE))]`.
  5. The page loop: `bytes` starts at the page's own header (today's `overhead` with its real `start`). Add the next task while `bytes + taskBytes + (end > start ? 1 : 0) <= MAX_PLAINTEXT_BYTES`, and drop the `end > start &&` exemption. By 3 and 4 the first task of every page passes, so each page has at least one task and the loop ends.
  - Why every page fits: a problem page is at most about 150 + 256 + 8192 bytes. The header of a task page is at most `header`, which is at most about 150 + 256 + 8192 bytes, and the tasks are added only while the exact total fits.
  - Tests in `apps/desktop/tests/unit/phone-backlog.spec.ts`, each failing before the fix:
    - `every list page fits whatever the task sizes`: the reviewer's construction (11 small tasks, `isReady` false, the last title sized to exactly fill a `start: 0` page), run for every title length from 40 below to 40 above that size. Every page of every run is at most `MAX_PLAINTEXT_BYTES` bytes, and the pages hold all 11 ids in order.
    - `every problem page fits whatever the statuses and the error say`: `backlogListMessages` with `parseStatuses("s".repeat(66000))` gives one page with the problem `cli_error` `STATUSES_TOO_LONG` and no `statuses`. A task with 2000 labels of 64 bytes gives one page with `LIST_TASK_TOO_LARGE`. Through a `PhoneView` with the fake backlog, a list read that throws an error with a 100000-character message gives one problem page. Every one of them is at most `MAX_PLAINTEXT_BYTES` bytes.
    - `a request with an over-long project or task id gets no answer`: `backlog_watch` and `backlog_task_request` with a 300-byte project, and `backlog_task_request` with a 300-byte task id that matches `BACKLOG_TASK_ID`, send nothing, and the fake records no watch.
  - Run `node /tmp/pi-pr242-rust.xLFXql/review-page-boundaries.mjs` from the worktree; it exits 0.
- [x] R2.2 Commit the design.md edits of this round with R2.1. Then run the `Verified by` commands of `specs/desktop-remote-api/spec.md` and `specs/remote-client-core/spec.md`, the whole `phone-backlog.spec.ts`, `pnpm --dir apps/desktop exec tsc -p tsconfig.electron.json --noEmit` and `pnpm check:architecture`. Push.

Refuted: none.
