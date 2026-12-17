Local scenario checks are waived for this task. Do not run tests locally. GitHub CI runs them. Still build and lint where the task says so.

## 1. Simulator reuse in the UI test command

- [x] 1.1 In `apps/ios/scripts/ios.test.mjs`, change the fake `xcrun` so it appends every call (all arguments on one line) to `$FAKE_DIR/calls`, keeps its device list in `$FAKE_DIR/devices.json` (`{"devices":{"fake-runtime":[...]}}`), adds `{ name, udid: "FAKE-UDID", state: "Shutdown", isAvailable: true }` on `simctl create <name> ...` and prints the udid, sets the device's state to `Booted` on `simctl boot <udid>`, and removes a device on `simctl delete <udid>`. Let a test seed `devices.json`. Remove the tests "a passing run with a deleted simulator exits 0" and "a simulator that is not deleted fails the command". Keep the other tests working with the new fake.
- [x] 1.2 Add the test "a second run reuses the worktree simulator and resets the app": two runs of `ios.mjs test --no-build --only <test>` with the same `FAKE_DIR`. Assert both exit 0, one `simctl create` with the name `pi-ios-test <repo root>`, no `simctl delete` or `simctl shutdown`, `simctl boot FAKE-UDID` and `simctl bootstatus FAKE-UDID -b` in the first run only, and `simctl uninstall FAKE-UDID me.kirsteins.pi` and `simctl keychain FAKE-UDID reset` before each `xcodebuild` (let the fake `xcodebuild` also append a line to `$FAKE_DIR/calls`).
- [x] 1.3 Add the test "prune deletes only the simulators of removed worktrees": seed `devices.json` with `pi-ios-test <an existing temp folder>`, `pi-ios-test <a missing path>` and `iPhone 17`, run `ios.mjs prune-simulators`, and assert exit 0 and one `simctl delete` for the missing folder's udid.
- [x] 1.4 Change `apps/ios/scripts/ios.mjs` as design decisions 1 to 5 say. Both new tests pass in CI. Commit with this OpenSpec change folder, push, and open a draft pull request against `jk`.

## 2. Model and thinking level in the protocol and the projection

- [x] 2.1 Write `crates/pi-remote-protocol/tests/summary.rs` with `thread_summary_model_and_thinking_level_are_optional` as the protocol scenario says.
- [x] 2.2 Add the two fields to `ThreadSummary` (design decision 6). Set them to `None` at every other Rust constructor (`crates/pi-remote-core/src/demo.rs` is changed in 3.2, `tests/common/mod.rs`, `tests/mirror.rs`). Regenerate the generated types with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated` and commit them.
- [x] 2.3 Add the test "a thread summary carries the session's model and thinking level" to `apps/desktop/tests/unit/phone-projection.spec.ts`, and change `projectThreads` as design decision 7 says. Commit and push.

## 3. Composer view in the core

- [x] 3.1 Add `composer_view_follows_the_summary_the_run_state_and_the_connection` to `crates/pi-remote-core/tests/mirror.rs`, using the helpers of `unreachable_desktop_keeps_a_stale_read_only_view`.
- [x] 3.2 Add the fields to `ComposerView` and fill them in `view()`; set the demo's model and thinking level (design decision 8). Regenerate the Swift types with `node apps/ios/scripts/ios.mjs generate`. Commit and push.

## 4. iOS composer

- [x] 4.1 In `apps/ios/PiUITests`, replace every `app.textFields["composer-field"]` with `app.element("composer-field")` and remove `testComposerSendsSteersQueuesAndStops` (design decision 16).
- [x] 4.2 Add `testComposerLooksLikeTheDesktop` and `testComposerSteersQueuesAndStopsWhileRunning` to `DemoTests.swift` as the two composer scenarios say. Read the placeholder with `placeholderValue`, and the field's height with `app.element("composer-field").frame.height` (type newlines with `typeText("\n")`), the enabled state with `isEnabled`, and the chips with `app.element(...).label`. In the running test, do the running checks first, with short waits.
- [x] 4.2a Add `testComposerShowsStaleAndPending` to `DemoTests.swift` as its scenario and design decision 14 say.
- [x] 4.3 In `LayoutTests.tooSmall`, add `app.element("composer").descendants(matching: .button)` to the `.thread` queries.
- [x] 4.4 Rewrite `ComposerBar.swift` and `CardBar.swift`, add `StreamingMark.swift`, and make the two small `ThreadScreen.swift` edits (design decisions 9 to 14). Run `pnpm check:ios` and `node apps/ios/scripts/ios.mjs build`; fix every warning. Commit and push.
- [x] 4.5 Merge `jk` into the branch if TASK-360.33 has landed, and resolve `ThreadScreen.swift` and `CardBar.swift` by keeping this change's composer and card row frame and the sibling's transcript and option styling.

## Review fix round 1

- [x] R1.1 (finding 1, rule 2: a desktop select card with many short options passes `phoneCard`, which caps bytes and not the option count. The options' `HStack` in `CardBar.swift` does not scroll. With 44-point options it is wider than the phone, so the last options are clipped and cannot be tapped. That breaks the requirement that every card option can be tapped at 44 by 44 points.) The options must scroll sideways.
  - **Fix:** in `apps/ios/Pi/Views/CardBar.swift`, wrap the options `HStack` (the `if open` branch) in `ScrollView(.horizontal, showsIndicators: false) { ... }` with `.accessibilityIdentifier("card-options")`. Keep the `card-pending` `ProgressView` inside the `HStack`, after the options. Change nothing else in the row.
  - **Seam:** in `ComposerBar.swift`, add a case to `seamed`: `case "many-options": card?.options = (1...10).map { "Option \($0)" }`.
  - **Test:** add `testCardOptionsScrollSideways` to `apps/ios/PiUITests/DemoTests.swift`. Launch the demo with `PI_TEST_COMPOSER=many-options` (use the `environment` parameter of `launchDemo`), open `demo-2`, and wait for `card-option-0`. Swipe left on `app.element("card-options")` up to 5 times, stopping when `card-option-9` is hittable. Then assert that `card-option-9` is hittable, its frame is at least 43.5 by 43.5 points, and the frame lies inside `app.windows.firstMatch.frame`. Before the fix, the row does not scroll, so `card-option-9` stays off the screen and never becomes hittable. Do not run it locally; CI runs it with `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testCardOptionsScrollSideways`.
- [x] R1.2 (finding 2, rule 2: the user hides the options of a card, then closes it, and the next card has the same heading. `ComposerBar` keys `CardBar` by `card.heading`, so SwiftUI keeps the old `open = false` state, and the new card shows with its options hidden. That breaks "the options show when the card appears".) Key the card row by the card's id.
  - **Fix:** add `pub id: String` (doc comment `/// The card id.`) as the first field of `CardView` in `crates/pi-remote-core/src/view.rs`. Fill it with `id: card.id.clone()` in `view()` in `crates/pi-remote-core/src/app.rs`. Regenerate the Swift types with `node apps/ios/scripts/ios.mjs generate`. In `ComposerBar.swift`, change `.id(card.heading)` to `.id(card.id)`. Fix any Rust test that builds a `CardView` literal.
  - **Test:** add `card_view_id_follows_the_card_when_the_heading_repeats` to `crates/pi-remote-core/tests/cards.rs`, using the helpers `card`, `snapshot_with`, `open` and `thread_view` of that file. The open thread gets a snapshot with the cards `c1` and `c2`, both with the heading "Approve the design". Assert `thread_view(&shell).card.unwrap().id == "c1"`. Then a snapshot or card change with only `c2` arrives (use `card_change` with the next seq). Assert the card's id is now `"c2"` while the heading is unchanged. Before the fix, the test does not compile, because `CardView` has no `id`. CI runs it with `node scripts/check-cargo-test.mjs pi-remote-core cards card_view_id_follows_the_card_when_the_heading_repeats`. The SwiftUI keying itself is the one-line `.id(card.id)` change.
- [x] R1.3 Commit with the regenerated types, and push.

No finding is refuted. The contract does not change: no scenario text or `Verified by` command changes. R1.1 and R1.2 add regression tests and one more value for the debug seam.
