## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Measure before (Decisions 4 and 5)

Do this section before you change `ffi.rs`, `view.rs`, `app.rs`, `mirror.rs` or any Swift file.

- [x] 1.1 Write `crates/pi-remote-core/tests/view_cost.rs` (Decision 4, Rust part). Run `cargo test --release -p pi-remote-core --test view_cost -- --nocapture` and see it pass.
- [x] 1.2 Write `apps/ios/tools/view-cost` and the `view-cost` subcommand in `apps/ios/scripts/ios.mjs` (Decision 4). Run the scenario's `Verified by` command from `specs/streaming-cost/spec.md` and see it pass. Keep its output: these are the "Before" numbers.
- [x] 1.3 Write `apps/desktop/tests/unit/transcript-stream-cost.spec.ts` (Decision 5). Run its scenario's `Verified by` command and see it pass. Keep its output.

## 2. No render when nothing changed (Decision 1)

- [x] 2.1 In `crates/pi-remote-core/tests/ffi.rs`, write `an_event_that_changes_nothing_visible_requests_no_render` from its scenario in `specs/remote-client-core/spec.md`. Use the existing `connecting`, `update`, `resolve` and `view` helpers. See it fail.
- [x] 2.2 Implement Decision 1 in `crates/pi-remote-core/src/ffi.rs`. Run the scenario's `Verified by` command and the whole `ffi` test target.

## 3. Drop the duplicate entries (Decision 2)

- [x] 3.1 In `crates/pi-remote-core/tests/items.rs`, extend `consecutive_tool_entries_fold_into_one_group` to the modified scenario: replace the check of `entries` with `first_index == Some(10)` and `serde_json::to_value(&thread_view)` having no key `entries`. `serde_json` is already a dependency of `pi-remote-core`, so the test can use it. See it fail to compile or fail.
- [x] 3.2 Implement Decision 2 in `view.rs`, `app.rs` and `mirror.rs`, and change `apps/ios/Pi/Views/ThreadScreen.swift:232` to `.id(thread.firstIndex)`. Update every core test that reads `thread.entries` (`mirror.rs`, `reconnect.rs`, `merge_queue.rs`, `versions.rs`, `pairing.rs`, `connection.rs`, `items.rs`) to read `items` or `first_index`, keeping each test's meaning. Run the scenario's `Verified by` command, then `pnpm check:rust`.

## 4. Decode off the main thread (Decision 3)

- [x] 4.1 Add `- path: Pi/Shell/ViewPublisher.swift` to the `PiUITests` sources in `apps/ios/project.yml`. Write `apps/ios/PiUITests/ViewPublisherTests.swift` (class `ViewPublisherTests`, `@MainActor`) from its scenario in `specs/ios-app/spec.md`. Record the main-thread flag from the decode closure through a small lock-guarded class in the test file. Write an empty `ViewPublisher` with the signatures of Decision 3 so it compiles, and see the test fail.
- [x] 4.2 Implement `ViewPublisher` of Decision 3. Run the scenario's `Verified by` command.
- [x] 4.3 Write `apps/ios/scripts/core-shell-publish.test.mjs` (Decision 3) from the scenario "CoreShell routes its own events and the core's answers to the right origin", and add it to `test:guards` in the root `package.json`. See it fail on today's `CoreShell.swift`.
- [x] 4.4 Implement the `CoreShell` changes of Decision 3. Run both ios-app scenarios' `Verified by` commands, then `pnpm check:ios`.

## 5. Record the numbers (Decision 6)

- [x] 5.1 Write `scripts/streaming-cost.test.mjs` and add it to `test:guards` in the root `package.json`. See it fail while `docs/streaming-cost.md` is missing.
- [x] 5.2 Run `node apps/ios/scripts/ios.mjs view-cost` again for the "After" numbers. Write `docs/streaming-cost.md` with the "Before" numbers of 1.2, the "After" numbers, and the desktop numbers of 1.3. Run the scenario's `Verified by` command. Copy the two tables into a section `## Results` at the end of this change's `design.md`.

## 6. Close

- [x] 6.1 Run every scenario's `Verified by` command, `pnpm check:rust`, `pnpm check:ios` and `pnpm check`. Review the diff for unused code, such as a leftover `publishView`, `EntryView` or `entries_view`.

## Review fix round 1

Five BLOCKING findings were checked and all are accepted. The user also chose to fix the reviewer's note about the Before workload. Four scenarios change their text, and none changes its `Verified by` command: the FFI no-render scenario, the phone benchmark scenario, the "document records the numbers" scenario and its requirement. Commit the spec edits under `openspec/changes/render-only-what-changed/specs/` with the first fix below.

- [x] R1.1 (finding 1, rule 3: a mutation inside the review bar passes the guard) `CoreShell.handle` forwarding. In `apps/ios/scripts/core-shell-publish.test.mjs`, `checkCoreShell` also takes `const handle = body(source, "private func handle(")`. It throws `"handle must forward its origin to perform."` unless `handle` contains `perform(request.effect, id: request.id, origin: origin)`. It throws `"handle must not pick an origin."` when `handle` contains `.send` or `.resolve`. Add the fixture test `the check fails when handle forwards a fixed origin`. It replaces `perform(request.effect, id: request.id, origin: origin)` with `perform(request.effect, id: request.id, origin: .send)` in `real`, asserts that the text changed, and expects a throw matching `/handle/`. Before the fix, this test fails with "Missing expected exception". Do not change `CoreShell.swift`.
- [x] R1.2 (finding 2, rule 3: header swap passes) and R1.3 (finding 3, rule 1: valid number updates break the negative tests) in `scripts/streaming-cost.test.mjs`:
  - Add `function header(text)`. It returns the trimmed cells of the first line in `text` that starts with `|`. `readCost` throws `'The Phone table header must be "Measure | Before | After".'` unless the Phone header is `["Measure", "Before", "After"]`. It throws `'The Desktop table header must be "Measure | Value".'` unless the Desktop header is `["Measure", "Value"]`.
  - Add the `## Method` check of the scenario. `section(markdown, "Method")` must hold a line matching `/^Before:.*\b[0-9a-f]{7,40}\b/m` and a line matching `/^After:/m`. Otherwise it throws `'The Method section needs a "Before:" line with a commit id and an "After:" line.'`.
  - Add the exported helper `setRow(markdown, label, values)`. It replaces the whole line matching `^\|\s*<escaped label>\s*\|.*$` (flag `m`) with `| <label> | <values joined by " | "> |`. It throws when no line matched.
  - Rewrite every negative test so no mutation depends on a measured value. Each test asserts that the mutated text differs from `real`.
    - Non-number: `setRow(real, "View bytes", ["n/a", "1"])` -> `/non-negative/`.
    - Not smaller: `setRow(real, "View bytes", ["5", "5"])` and `setRow(real, "Renders reaching the shell", ["3", "4"])` -> `/smaller/`.
    - Date: `real.replace(/^Measured on \d{4}-\d{2}-\d{2}/m, "Measured on soon")` -> `/Measured on/`.
    - Header swap: replace the Phone header line `/^\|\s*Measure\s*\|\s*Before\s*\|\s*After\s*\|\s*$/m` with `| Measure | After | Before |` -> `/header/`.
    - Method: `real.replace(/^Before:.*$/m, "Before: later")` -> `/Method/`.
  - Add a test `valid number updates keep the document valid`. It applies `setRow(real, "View bytes", ["99999", "1"])` and `setRow(real, "Swift decode (ms)", ["9", "8"])` and expects no throw. Before the fix, this test fails, because the old tests replaced literal numbers.
- [x] R1.4 (finding 4, rule 3: the test cannot tell last-sent bytes from fresh bytes) In `an_event_that_changes_nothing_visible_requests_no_render` in `crates/pi-remote-core/tests/ffi.rs`, add `Event::EditDraft { thread: "T".into(), text: "draft".into() }` to the loop of events, after `CancelConfirm`. The loop asserts that it makes no render and that `core.view() == before`. After the closed socket, also assert `view(&core).drafts == vec![DraftView { thread: "T".into(), text: "draft".into() }]`. Before the fix, the reviewer's mutation (`view()` encodes fresh) fails the `core.view() == before` check for `EditDraft`. The product code does not change.
- [x] R1.5 (finding 5, rule 3: shrinking the reply passes) In `crates/pi-remote-core/tests/view_cost.rs`:
  - Add `fn paragraph_text(blocks: &[BlockView]) -> String`. It panics with "only paragraphs expected" on any block that is not `BlockView::Paragraph`. For each paragraph it joins `spans[..].text`, then joins the paragraphs with `"\n\n"`.
  - Replace the `grown` binding and the `grown.contains(...)` assertion. Bind `let reply = match thread.items.last() { Some(ItemView::Reply { blocks, .. }) => paragraph_text(blocks), other => panic!(...) };`, then add two assertions:
    - `assert_eq!(reply, text, "frame {f}: the reply shows the streamed text")`
    - `assert!(reply.len() > last_reply_len, "frame {f}: the reply grew")`

    Before the loop, write `let mut last_reply_len = "Start".len();`. At the end of each frame, set `last_reply_len = reply.len();`.
  - Do not change the workload line `text.push_str(if f % 20 == 19 { "\n\nword" } else { " word" });`. The reviewer's mutation (text reset to `Start word` on frame 100) then fails the growth assertion.
- [x] R1.6 (the user's note decision: Before must come from the final workload) Remeasure both phone columns on the final workload. Do this after R1.5.
  1. Run `git worktree add --detach "<scratch folder>/before-1c1b9366a" 1c1b9366a`. Commit `1c1b9366a` is the base `664d21ef4` plus the benchmark only, with no product change.
  2. Copy this worktree's `crates/pi-remote-core/tests/view_cost.rs` (after R1.5) over the one in the scratch worktree. It uses only `items`, `ItemView`, `BlockView` and `SpanView`, which all exist at `1c1b9366a`.
  3. In the scratch worktree, run `node apps/ios/scripts/ios.mjs view-cost` 5 times. Take the median of each number. Use `render requests` as Before for "Renders reaching the shell".
  4. In this worktree, run `node apps/ios/scripts/ios.mjs view-cost` 5 times and take the medians as After. Use `changed views` for "Renders reaching the shell".
  5. Write the medians into the Phone table of `docs/streaming-cost.md`. Add a section `## Method` above the `Measured on` line, with these two lines:
     - `Before: commit 1c1b9366a (base 664d21ef4 plus the benchmark, no product change) with the final view_cost.rs workload copied in; median of 5 runs of node apps/ios/scripts/ios.mjs view-cost.`
     - `After: this change's final commit, same workload and command; median of 5 runs.`
  6. Update the `Measured on` date. Copy the new Phone table into `## Results` in `design.md`.
  7. Run `git worktree remove "<scratch folder>/before-1c1b9366a"`.
  8. Run `node --test scripts/streaming-cost.test.mjs` and `node apps/ios/scripts/ios.mjs view-cost`.
- [x] R1.7 Run every scenario's `Verified by` command, `pnpm check:rust` and `pnpm test:guards`. Push.

## Review fix round 2

One BLOCKING finding was checked and accepted. The contract does not change: no scenario text and no `Verified by` command changes.

- [x] R2.1 (rule 3: a header with an extra cell and no closing pipe passes, although the scenario requires the header to be exactly `Measure`, `Value`) I confirmed it in `scripts/streaming-cost.test.mjs`. `header()` splits `| Measure | Value | Unexpected` into `["", " Measure ", " Value ", " Unexpected"]`, and `.slice(1, -1)` drops the real cell `Unexpected`.
  - Fix: in `header(text)`, trim the found line. If the trimmed line does not both start and end with `|`, return `[]`. Then split, slice and trim as today. `readCost` then throws its existing header error, because `[]` never matches.
  - Add the test `a header with an extra cell or no closing pipe throws`. It runs two mutations of `real`:
    - replace the Desktop header line (`/^\|\s*Measure\s*\|\s*Value\s*\|\s*$/m`) with `| Measure | Value | Unexpected`;
    - replace the Phone header line (`/^\|\s*Measure\s*\|\s*Before\s*\|\s*After\s*\|\s*$/m`) with `| Measure | Before | After | Extra |`.

    For each, assert that the text changed and that `readCost` throws `/header/`. Before the fix, the first mutation does not throw ("Missing expected exception"). The second already throws and guards the closing-pipe case.
  - Run `node --test scripts/streaming-cost.test.mjs` and `pnpm test:guards`. Push.
