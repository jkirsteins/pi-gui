## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the root cause, the names and the file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. The record reaches the phone (Decision 1)

- [x] 1.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, add the `setup` option `laterStoreTool?: boolean`. When set, write the project extension `pick-store-later.ts` before the project's commit: on `before_agent_start`, when the prompt includes "Work on backlog task TASK-1.3", `await ctx.ui.select("Which store?\n\nPick where the data lives.", ["Disk", "Memory"])`. Copy the shape of the existing `storeTool` option.
- [x] 1.2 In the same file, write the test "the phone gets the record of a subtask card raised after a restart" from its scenario in `specs/desktop-remote-api/spec.md`. Skip it off macOS with `test.skip(process.platform !== "darwin", "Phone access runs on macOS only")` inside the test. Steps: `setup({ laterStoreTool: true })`, `startLocalRelay()`, `approveWorkflow`, wait for TASK-1.2's lead, `finishLead(s, "TASK-1.2")`, `createNamedThread(s.window, "Other")`, close the harness. Add `remoteRelayUrl: relay.url` to the existing `ui-state.json` in `s.fixture.userDataDir` (read it, merge, write it back; do not replace it). Relaunch with `launchBacklogFixture(s.fixture, { repositories: [s.project] })`, then `turnOnPhoneAccess`, `createRemotePairing`, `startInteractivePhone({ payload, identity: newTestPhoneIdentity(), pair: true })`, `allowAwaitingPhone`, and send `subscribe` with the workflow thread's key. Poll `tickWorkflows` until TASK-1.3 has a lead. Then scan every message in `phone.received` and, if needed, wait with `phone.next(..., 60_000)` until a `state_snapshot` or `state_change` had `cards` with heading "Which store?" and a transcript entry with kind `question`, text "Which store?", no `question.outcome` and one section. Stop the phone and the relay in `finally` (`stopStartedRelays` in `test.afterEach` or a direct close). Never open the workflow thread in the window. Run it and see it fail.
- [x] 1.3 Make Decision 1's change in `apps/desktop/electron/application/app-store.ts`. Run `pnpm --dir apps/desktop build`, then the scenario's `Verified by` command, and the existing tests "a lead's question shows to the user in the workflow thread by default", "a lead's cards are answered in the workflow thread" and "a lead's question is answered through the workflow thread" in the same file.
- [x] 1.4 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts apps/desktop/tests/unit/sub-thread-cards.spec.ts apps/desktop/tests/unit/phone-view.spec.ts`.

## 2. The core names the context and scrolls to it (Decisions 2 and 3)

- [x] 2.1 In `crates/pi-remote-core/tests/cards.rs`, write `the_card_points_at_its_record_and_show_context_leaves_the_bottom` from its scenario in `specs/remote-client-core/spec.md`. For the bottom pin, send `Event::TranscriptGeometry` samples as `crates/pi-remote-core/tests/scroll.rs` does (open at top 1200, bottom 2000, content 2000; then top 1200, bottom 2000, content 2400). It does not compile yet; that is the failing state.
- [x] 2.2 Add `Viewport::leave_bottom` in `crates/pi-client-core/src/viewport.rs` (Decision 3), with a one-line doc comment.
- [x] 2.3 Add `CardView::context`, `TranscriptScrollView::to_context`, `Event::ShowCardContext` and their handling in `crates/pi-remote-core` (Decisions 2 and 3). Fix every other place that builds a `CardView` or `TranscriptScrollView`, including other tests.
- [x] 2.4 Run the scenario's `Verified by` command, then `pnpm check:rust`.

## 3. The iOS button (Decision 4)

- [x] 3.1 In `apps/desktop/tests/production/ios-app.spec.ts`, write the test "the simulator app scrolls from the card to its long context" from its scenario in `specs/ios-app/spec.md`. Copy the shape of "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark": build with `ios.mjs build`, local relay, `startStopWorkRig`, thread "Alpha", pairing, Allow, then send "start" from the window. Use a new extension `askLongChoiceExtension(logDir)` whose tool `ask_choice` calls `ctx.ui.select("Which database?\n" + lines, ["Postgres", "SQLite"], { signal })`, where `lines` is "Line 1" to "Line 80" joined by "\n". Run `ios.mjs test --no-build --only PiUITests/DesktopE2ETests/testShowsCardContext --env PI_E2E_PAYLOAD=<payload>` and require exit code 0.
- [x] 3.2 In `apps/ios/PiUITests/DesktopE2ETests.swift`, write `testShowsCardContext`. Pair as `testAnswersCards` does, open Alpha with `alphaId`, wait for `card-heading` "Which database?", and check that `app.buttons["card-context"]` exists with the label "Show context". Find the record heading with `app.staticTexts.matching(NSPredicate(format: "identifier BEGINSWITH 'question-heading-' AND label == 'Which database?'")).firstMatch` and assert it does not exist or is not hittable. Tap `card-context`. Poll up to 10 seconds until the heading exists and is hittable.
- [x] 3.3 Make Decision 4's changes in `apps/ios/Pi/Views/CardBar.swift` and `apps/ios/Pi/Views/ThreadScreen.swift`. Run `node apps/ios/scripts/ios.mjs build`, the scenario's `Verified by` command, and `pnpm check:ios`.
- [x] 3.4 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark"` to check the existing card flow still passes.

## 4. Close

- [x] 4.1 Review the diff for leftovers and unused code. Run `pnpm check`.

## Review fix round 1

- [x] R1.1 (Rule 3: a check misses a failure the review bar covers. The bar covers the core's context rule, including "record missing".) In `crates/pi-remote-core/tests/cards.rs`, in `the_card_points_at_its_record_and_show_context_leaves_the_bottom`, replace the last snapshot step

  ```rust
  shell.deliver(&mut desktop, &snapshot_with(4, fifty(), vec![c1]));
  ```

  with a snapshot that also holds another card's waiting record with one section:

  ```rust
  let mut other = fifty();
  other.push(question(50, "c2", None, &[""]));
  shell.deliver(&mut desktop, &snapshot_with(4, other, vec![c1]));
  ```

  Keep the assertion `assert_eq!(thread_view(&shell).card.unwrap().context, None);` after it. Change no product code. Why it fails before the fix: with the `q.id == card.id` check removed from `card_view` in `crates/pi-remote-core/src/app.rs`, the old fixture had no question entry, so the test still passed. The new fixture gives `Some(50)` instead of `None` (the designer checked this on a scratch clone of head 14b41c808: the mutant passes the old test, fails the new one at cards.rs:637, and the real code passes the new one). Run `node scripts/check-cargo-test.mjs pi-remote-core cards the_card_points_at_its_record_and_show_context_leaves_the_bottom` and `pnpm check:rust`, then commit and push.
