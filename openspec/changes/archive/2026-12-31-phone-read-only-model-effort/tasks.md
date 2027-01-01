## 1. Test first

- [x] 1.1 Read `design.md` and use its names. Add the threads, the pills and the `ThreadModelOptionsRequest` answer of Decision 4 to `crates/pi-remote-node/examples/fake_desktop.rs`.
- [x] 1.2 Add `testAReadOnlyThreadShowsItsModelAndEffort` to `apps/ios/PiUITests/FakeDesktopTests.swift` for both scenarios. Open `thread-idle-1-title`, tap `pill-worker`, and check the first scenario. Look for the chips in `app.staticTexts`, and check that `app.buttons` has neither. Then tap `pill-plain-worker`, wait until `composer-model` is gone, and check the second scenario. Keep the test short: SwiftLint allows 250 lines in the class. Run it and see it fail because the model does not show.

## 2. The chips

- [x] 2.1 Move `chip(_:)` of `ComposerBar` into `ComposerChip` (Decision 1).
- [x] 2.2 Draw the chips in `ReadOnlyBox` and pass `composer` from `ThreadScreen` (Decision 2). Run the check and see it pass.

## 3. Finish

- [x] 3.1 Run `node apps/ios/scripts/ios.mjs lint`, `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests`, `cargo fmt --check` and `cargo clippy --locked -p pi-remote-node --examples`. Commit and push.

## Scenario checks

### ios-app

#### The read-only box shows the thread's model and effort

- A read-only worker shows its model and effort without menus: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testAReadOnlyThreadShowsItsModelAndEffort`
  (about 2 min)
- A read-only worker without a model and effort shows no chips: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testAReadOnlyThreadShowsItsModelAndEffort`
  (about 2 min)

## Review fix round 1

- [x] R1.1 Accepted under blocking rule 3: the check passes when placeholders without identifiers show, and the review bar says that a missing value shows no chip. Change only `testAReadOnlyThreadShowsItsModelAndEffort` in `apps/ios/PiUITests/FakeDesktopTests.swift`. Change no app code.
  - Delete the line `XCTAssertTrue(notice.exists)`. The new lines read the frame of the notice, and that fails the test when the notice is missing. The class is at the SwiftLint limit of 250 lines, so the line must go.
  - Directly after the line with the message `"no effort chip"`, add these two lines. They allow no text below the notice except the label of the button:

    ```swift
    let below = app.staticTexts.allElementsBoundByIndex.filter { $0.frame.minY >= notice.frame.maxY }
    XCTAssertEqual(below.map(\.label).filter { $0 != "Chat with Lead" }, [], "no placeholder")
    ```

  - Prove that the test can fail. In `ReadOnlyBox` (`apps/ios/Pi/Views/TaskPillRow.swift`), add this branch to `if composer.model != nil || composer.thinkingLevel != nil { ... }` for one run: `else { HStack { ComposerChip(label: "Choose model"); ComposerChip(label: "Thinking") } }`. The test must fail with `["Choose model", "Thinking"]` and "no placeholder". Remove the branch. The test must pass. The old test passes with this branch, because it looks only for the two identifiers.
  - Run the scenario check and `node apps/ios/scripts/ios.mjs lint`. Commit this file with the test, and push.
