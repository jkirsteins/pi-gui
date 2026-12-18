## 1. Keyboard closes on a drag

- [x] 1.1 Add `testTranscriptDragClosesTheKeyboard` to `apps/ios/PiUITests/DemoTests+Composer.swift`, as its scenario says. Open `demo-2` with `launchDemo()` and `openThread`. Tap `app.element("composer-field")` and wait up to 5 seconds for `app.keyboards.firstMatch`. Drag with `app.element("transcript").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)), withVelocity: .slow, thenHoldForDuration: 0.1)`. Assert `app.keyboards.firstMatch.waitForNonExistence(timeout: 5)`. Run it and see it fail.
- [x] 1.2 Add `.scrollDismissesKeyboard(.interactively)` to the transcript `ScrollView` in `apps/ios/Pi/Views/ThreadScreen.swift` (design decision 1). Run `node apps/ios/scripts/ios.mjs build`, then `node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/DemoTests/testTranscriptDragClosesTheKeyboard`. Commit with this OpenSpec change folder, push, and open a draft pull request against `jk`.

## 2. The card is the last transcript item

- [x] 2.1 Delete `testCardOptionsScrollSideways` from `DemoTests+Composer.swift`. Add `testCardIsTheLastItemOfTheTranscript` there, as its scenario says. Launch with `launchDemo(environment: ["PI_TEST_COMPOSER": "many-options"])`, open `demo-2`, wait for `card-option-0`, tap the composer field and wait for the keyboard. Let `transcript = app.scrollViews["transcript"]`. Check:
  - `transcript.descendants(matching: .any)["card-heading"].exists` and `transcript.descendants(matching: .any)["card-option-9"].exists`;
  - `app.element("composer").descendants(matching: .any)["card-heading"].exists` is false;
  - `app.element("card-options").descendants(matching: .scrollView).count == 0`;
  - within 2 seconds `card-option-9` is hittable, `transcript.frame.contains(last.frame)`, and `last.frame.maxY <= app.element("composer").frame.minY`.
  
  Then, for each option 0 to 9, loop up to 10 times while it is not hittable. In each pass, drag inside the transcript with `press(forDuration: 0.05, thenDragTo:withVelocity: .slow, thenHoldForDuration: 0.3)`. Drag from normalized y 0.6 to 0.3 when the option exists and its `frame.minY > transcript.frame.midY`, else from 0.3 to 0.6 (design spike 3). Then assert that it is hittable, that its height is at least 43.5, and that `app.keyboards.firstMatch.exists`. Next, call `transcript.swipeDown()` 3 times and assert that `card-option-9` is not hittable. Then swipe up, up to 10 times, until it is hittable, and assert that it is hittable. Last, run the same drag loop for `card-option-0`, tap it, and wait up to 5 seconds for its value "checked". Run it and see it fail.
- [x] 2.1a Add `testLateCardShowsAtTheBottom` to `DemoTests+Composer.swift`, as its scenario says. Launch with `PI_TEST_COMPOSER` set to `many-options,late-card` and open `demo-2`. Assert at once that `app.staticTexts["card-heading"].exists` is false. Tap the composer field and wait for the keyboard. Wait up to 10 seconds for `card-option-9` to exist, then up to 2 seconds for it to be hittable. Assert `app.element("transcript").frame.contains(last.frame)`, `last.frame.maxY <= app.element("composer").frame.minY` and `app.keyboards.firstMatch.exists`.
- [x] 2.1b Add `testReadOnlyThreadShowsTheCardInTheTranscript` to `DemoTests+Composer.swift`, as its scenario says. Launch with `PI_TEST_COMPOSER=read-only`. Open `demo-2` by tapping `thread-demo-2-title`; do not use `openThread`, because it waits for the composer field. Wait up to 10 seconds for `app.element("read-only-notice")`, and assert its label and that `app.element("composer-field").exists` is false. Assert that `app.scrollViews["transcript"].descendants(matching: .any)["card-heading"]` and `["card-option-0"]` exist, that `card-option-0` is hittable, and that its `frame.maxY <= notice.frame.minY`. Tap it, and wait up to 5 seconds for the value "checked". Then assert that `app.buttons["send"]` exists and that its `frame.minY >= option.frame.maxY`.
- [x] 2.2 Change the views as design decisions 2 to 5 say: the card goes into the `LazyVStack` in `ThreadScreen.swift`; the `ViewThatFits` fallback leaves `CardBar.swift`; `ComposerBar` and `ReadOnlyBox` stop drawing the card; `seamed` moves to `ThreadScreen.swift`.
- [x] 2.3 In `testCardPendingSpinnerStaysInView`, change the last assertion to `app.element("transcript").frame.contains(spinner.frame)`, with the message "the spinner is inside the transcript". In `testDemoApprovalIsReadAndAnswered` (`DemoTests.swift`), add a loop right before the first `app.buttons["card-option-0"].tap()`: swipe up on `app.scrollViews["transcript"]`, up to 10 times, while `app.buttons["card-option-0"].isHittable` is false (design decision 6).
- [x] 2.4 Run `pnpm check:ios` and `node apps/ios/scripts/ios.mjs build`, and fix every finding and warning. Then run each of these with `node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/DemoTests/<name>`: `testCardIsTheLastItemOfTheTranscript`, `testLateCardShowsAtTheBottom`, `testReadOnlyThreadShowsTheCardInTheTranscript`, `testDemoApprovalIsReadAndAnswered`, `testComposerLooksLikeTheDesktop`, `testCardOptionsTickLikeCheckboxes`. Commit and push.

## 3. Regression runs

- [x] 3.1 Run `testComposerShowsStaleAndPending` and `testCardPendingSpinnerStaysInView` with `--only PiUITests/DemoTests/<name>`. They prove that the moved seam still works.
- [x] 3.2 Run `node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testTranscriptControlsAreBigEnoughToTap`.
- [x] 3.3 Run `node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip`. If it reports the card, fix the layout, not the probe. Commit and push any fix.

## Review fix round 1

- [x] R1.1 (finding 1, rule 1: reproduced by the reviewer in a standalone copy of the pin, and confirmed on the real screen in spike R1 below.) The bottom pin in `ThreadScreen.swift` tests "at the bottom" with `offset + container >= content - 4`. That ignores the scroll view's top content inset: the banner's `safeAreaInset`, and the padding that `.defaultScrollAnchor(.bottom)` adds above short content (51 to 182 points on the real screen). So at a true bottom the test is false, and the pin stops firing after its first jump. A correct bottom test alone does not help. `proxy.scrollTo(endID)` inside the `LazyVStack` then fires on every size change and lands about 580 points short of the end, as the stack re-estimates its height. Removing the pin is also wrong: then a thread that opens with a card can land at the top, because the stack swaps its estimated height for the real one. Replace the pin with a scroll to the bottom edge.
  - **Fix:** in `apps/ios/Pi/Views/ThreadScreen.swift`:
    - Remove the `ScrollViewReader { proxy in ... }` wrapper (keep its content), `private static let endID`, and the end marker `Color.clear.frame(height: 0).id(Self.endID)`.
    - Add `@State private var position = ScrollPosition(edge: .bottom)` to `ThreadScreen`.
    - On the transcript `ScrollView`, keep `.defaultScrollAnchor(.bottom)` and add `.scrollPosition($position)` right after it.
    - Change `ScrollMetrics` to exactly three fields: `var visibleBottom: CGFloat`, `var content: CGFloat`, `var container: CGFloat`. In the `onScrollGeometryChange` transform, fill them with `geometry.visibleRect.maxY`, `geometry.contentSize.height` and `geometry.containerSize.height`.
    - Make the action: `if old.container != new.container || old.content != new.content, old.visibleBottom >= old.content - 1 { position.scrollTo(edge: .bottom) }`.
    - Put one comment line above `onScrollGeometryChange`: `// The lazy stack swaps estimated heights for real ones; scroll to the edge, not to an id.`
    - Change nothing else (`scrollDismissesKeyboard`, the card, the seams).
  - **Test:** there is no new test. No demo flow fails with the old pin on the real screen, because `.defaultScrollAnchor(.bottom)` covers the cases where the old pin stays silent. So no repository test can fail before this fix. The existing checks do catch the two real failure modes of this code. Without a pin, `testReadOnlyThreadShowsTheCardInTheTranscript` fails (2 of 2 runs). With a correct bottom test plus `scrollTo(id)`, `testCardIsTheLastItemOfTheTranscript`, `testLateCardShowsAtTheBottom` and `testDemoApprovalIsReadAndAnswered` fail. The fix must pass, each run alone with `node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/<Class>/<name>`:
    - `DemoTests/testCardIsTheLastItemOfTheTranscript`
    - `DemoTests/testLateCardShowsAtTheBottom`
    - `DemoTests/testReadOnlyThreadShowsTheCardInTheTranscript`
    - `DemoTests/testDemoApprovalIsReadAndAnswered`
    - `DemoTests/testTranscriptDragClosesTheKeyboard`
    - `DemoTests/testOpenThreadStreamsAndLoadsOlder`
    - `DemoTests/testStreamingReplyStaysInsideTheWindow`
    - `DemoTests/testComposerShowsStaleAndPending`
    - `DemoTests/testCardPendingSpinnerStaysInView`
    - `LayoutTests/testTranscriptControlsAreBigEnoughToTap`

    Spike R1 passed all of them on this exact pin.
- [x] R1.2 Run `pnpm check:ios` and `node apps/ios/scripts/ios.mjs build`, and fix every finding and warning. Commit with this `tasks.md` and `design.md`, and push.

No finding is refuted. The contract does not change: no scenario text or `Verified by` command changes.
