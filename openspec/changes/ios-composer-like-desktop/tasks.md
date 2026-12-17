Local scenario checks are waived for this task. Do not run tests locally. GitHub CI runs them. Still build and lint where the task says so.

## 1. Simulator reuse in the UI test command

- [ ] 1.1 In `apps/ios/scripts/ios.test.mjs`, change the fake `xcrun` so it appends every call (all arguments on one line) to `$FAKE_DIR/calls`, keeps its device list in `$FAKE_DIR/devices.json` (`{"devices":{"fake-runtime":[...]}}`), adds `{ name, udid: "FAKE-UDID", state: "Shutdown", isAvailable: true }` on `simctl create <name> ...` and prints the udid, sets the device's state to `Booted` on `simctl boot <udid>`, and removes a device on `simctl delete <udid>`. Let a test seed `devices.json`. Remove the tests "a passing run with a deleted simulator exits 0" and "a simulator that is not deleted fails the command". Keep the other tests working with the new fake.
- [ ] 1.2 Add the test "a second run reuses the worktree simulator and resets the app": two runs of `ios.mjs test --no-build --only <test>` with the same `FAKE_DIR`. Assert both exit 0, one `simctl create` with the name `pi-ios-test <repo root>`, no `simctl delete` or `simctl shutdown`, `simctl boot FAKE-UDID` and `simctl bootstatus FAKE-UDID -b` in the first run only, and `simctl uninstall FAKE-UDID me.kirsteins.pi` and `simctl keychain FAKE-UDID reset` before each `xcodebuild` (let the fake `xcodebuild` also append a line to `$FAKE_DIR/calls`).
- [ ] 1.3 Add the test "prune deletes only the simulators of removed worktrees": seed `devices.json` with `pi-ios-test <an existing temp folder>`, `pi-ios-test <a missing path>` and `iPhone 17`, run `ios.mjs prune-simulators`, and assert exit 0 and one `simctl delete` for the missing folder's udid.
- [ ] 1.4 Change `apps/ios/scripts/ios.mjs` as design decisions 1 to 5 say. Both new tests pass in CI. Commit with this OpenSpec change folder, push, and open a draft pull request against `jk`.

## 2. Model and thinking level in the protocol and the projection

- [ ] 2.1 Write `crates/pi-remote-protocol/tests/summary.rs` with `thread_summary_model_and_thinking_level_are_optional` as the protocol scenario says.
- [ ] 2.2 Add the two fields to `ThreadSummary` (design decision 6). Set them to `None` at every other Rust constructor (`crates/pi-remote-core/src/demo.rs` is changed in 3.2, `tests/common/mod.rs`, `tests/mirror.rs`). Regenerate the generated types with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated` and commit them.
- [ ] 2.3 Add the test "a thread summary carries the session's model and thinking level" to `apps/desktop/tests/unit/phone-projection.spec.ts`, and change `projectThreads` as design decision 7 says. Commit and push.

## 3. Composer view in the core

- [ ] 3.1 Add `composer_view_follows_the_summary_the_run_state_and_the_connection` to `crates/pi-remote-core/tests/mirror.rs`, using the helpers of `unreachable_desktop_keeps_a_stale_read_only_view`.
- [ ] 3.2 Add the fields to `ComposerView` and fill them in `view()`; set the demo's model and thinking level (design decision 8). Regenerate the Swift types with `node apps/ios/scripts/ios.mjs generate`. Commit and push.

## 4. iOS composer

- [ ] 4.1 In `apps/ios/PiUITests`, replace every `app.textFields["composer-field"]` with `app.element("composer-field")` and remove `testComposerSendsSteersQueuesAndStops` (design decision 16).
- [ ] 4.2 Add `testComposerLooksLikeTheDesktop` and `testComposerSteersQueuesAndStopsWhileRunning` to `DemoTests.swift` as the two composer scenarios say. Read the placeholder with `placeholderValue`, and the field's height with `app.element("composer-field").frame.height` (type newlines with `typeText("\n")`), the enabled state with `isEnabled`, and the chips with `app.element(...).label`. In the running test, do the running checks first, with short waits.
- [ ] 4.2a Add `testComposerShowsStaleAndPending` to `DemoTests.swift` as its scenario and design decision 14 say.
- [ ] 4.3 In `LayoutTests.tooSmall`, add `app.element("composer").descendants(matching: .button)` to the `.thread` queries.
- [ ] 4.4 Rewrite `ComposerBar.swift` and `CardBar.swift`, add `StreamingMark.swift`, and make the two small `ThreadScreen.swift` edits (design decisions 9 to 14). Run `pnpm check:ios` and `node apps/ios/scripts/ios.mjs build`; fix every warning. Commit and push.
- [ ] 4.5 Merge `jk` into the branch if TASK-360.33 has landed, and resolve `ThreadScreen.swift` and `CardBar.swift` by keeping this change's composer and card row frame and the sibling's transcript and option styling.
