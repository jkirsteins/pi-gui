## Context

`ThreadScreen.swift` draws the transcript as a `ScrollView` with a `LazyVStack` and `.defaultScrollAnchor(.bottom)`. Below it sit the pill row and then either `ComposerBar` or `ReadOnlyBox`. Both draw `CardBar` for `thread.card`. In `CardBar.swift`, the options sit in `ViewThatFits(in: .vertical) { options; ScrollView { options }.frame(maxHeight: 240) }`. When the keyboard opens, the screen gets short. Then the fallback scroll view, which has no minimum height, shrinks to almost nothing, and the options cannot be seen or tapped. The transcript has no `scrollDismissesKeyboard` modifier, so the default `.automatic` applies, and a drag does not close the keyboard.

`ComposerBar.swift` holds a debug-only seam, `seamed(_:_:)`, that reads `PI_TEST_COMPOSER` (`stale`, `pending`, `many-options`) and changes the composer and the card before they are drawn. The UI tests use it.

## Goals / Non-Goals

Goals: the keyboard closes on a downward drag of the transcript; the card is the last transcript item, at full height, with every option reachable.

Non-goals: the card's look, its chevron and x, the option rows, the composer's controls, the Rust core, and a demo thread in the core that is read-only and has a card (the debug seam covers it).

## Spikes

All spikes ran in a standalone SwiftUI app with XCUITests in `/tmp/kbspike`, outside the worktree. Its screen copies the thread screen's structure: a `ScrollView` with a `LazyVStack` of 40 messages, then a card with 10 options of 44 points each, with `.defaultScrollAnchor(.bottom)` and `.scrollDismissesKeyboard(.interactively)`. Below the scroll view there is a `TextField(axis: .vertical)`. They ran on iOS 27.0 simulators: iPhone SE (2nd generation) (the smallest supported phone), iPhone 18 Pro (the device type the per-worktree test simulator uses) and iPhone 18 Pro Max (the largest). Every test passed on all three.

1. **Drag closes the keyboard.** `XCUIElement.swipeDown()` on the transcript does not close the keyboard: the fling stays above the keyboard. What works: `press(forDuration: 0.1, thenDragTo:withVelocity: .slow, thenHoldForDuration: 0.1)` from the transcript's centre to the window at normalized `(0.5, 0.98)`. After that, `app.keyboards.firstMatch.waitForNonExistence(timeout: 5)` is true. **Control:** the same app with `.scrollDismissesKeyboard(.automatic)` (today's default) keeps the keyboard open after the same drag. So the check fails on today's code.
2. **The card stays at the bottom when the keyboard opens.** With the card as the last `LazyVStack` child and the keyboard open, the last option is hittable without any scrolling. The card's bottom equals the transcript's bottom minus the 16-point padding, within 2 points. Example frames on SE 2nd gen: transcript height 353, keyboard top 451, last option at y 284.5.
3. **Every option is reachable with the keyboard open.** Short slow drags inside the transcript (`press(forDuration: 0.05, thenDragTo:withVelocity: .slow, thenHoldForDuration: 0.3)` between normalized y 0.3 and 0.6) make each of the 10 options hittable in turn. The keyboard stays open throughout. Big `swipeDown(velocity: .slow)` loops overshoot, and the far options leave the lazy stack, so the test uses short drags and picks the direction from the option's position.
4. **A card that arrives later shows at the bottom.** A card added after launch, with the transcript at the bottom, shows with its last option hittable at the bottom of the transcript. A second run added the card 3 seconds after the screen appeared (a `.task` with `Task.sleep`), while the keyboard was already open. The last option was hittable without scrolling, above the composer, and the keyboard stayed open. This passed on iPhone SE (2nd generation) and iPhone 18 Pro.

Repository facts checked: `PI_TEST_COMPOSER=many-options` already exists and sets 10 options. The generated Swift type `ReadOnlyView` has a public `init(notice: String, lead: String)`, so a debug seam can build one. The demo card has one real option ("Confirm"), so the core ticks only index 0. Ticks of other indexes do nothing, so the new test ticks only the first option. The deployment target is iOS 18.0.

## Decisions

1. **Interactive dismissal.** Add `.scrollDismissesKeyboard(.interactively)` to the transcript `ScrollView` in `ThreadScreen.swift`, next to `.defaultScrollAnchor(.bottom)`.
2. **The card is the last child of the transcript's `LazyVStack`.** In `ThreadScreen.swift`, after the `ForEach`, add `if let card { CardBar(core: core, card: card, stale: composer.stale).id(card.id) }`. Here `composer` and `card` are the seamed values from decision 5. The `.id(card.id)` resets the chevron state for a new card, as it did in `ComposerBar`. No scroll code is added: `.defaultScrollAnchor(.bottom)` keeps the bottom in view (spikes 2 and 4).
3. **No inner scroll area.** In `CardBar.swift`, replace the `ViewThatFits { options; ScrollView { options }.frame(maxHeight: 240) }` with `options` alone. Keep `.accessibilityElement(children: .contain)` and `.accessibilityIdentifier("card-options")` on it. Nothing else in `CardBar` changes. The type and file keep their names to keep the diff small.
4. **The composer and the read-only box stop drawing the card.** In `ComposerBar.swift`, remove the `if let card { CardBar(...) }` block. `ComposerBar` keeps its `card` parameter, because `hasInput` needs `card?.ticked`. In `ReadOnlyBox` (`TaskPillRow.swift`), remove the `CardBar(...).id(card.id)` line. The Send button shown when `card.ticked != nil` stays in the box.
5. **The debug seam moves to `ThreadScreen` and gets two more values.** Move `seamed` (inside `#if DEBUG`) from `ComposerBar.swift` to `ThreadScreen.swift`. Change its signature to `seamed(_ composer: ComposerView, _ card: CardView?, _ readOnly: ReadOnlyView?) -> (ComposerView, CardView?, ReadOnlyView?)`. Keep its existing cases, and add:
   - `case "read-only": readOnly = ReadOnlyView(notice: "Subagents are read-only. The Lead Agent coordinates with them as necessary.", lead: "demo-1")`.
   - `late-card` is handled in `ThreadScreen`, because it needs state. Add, inside `#if DEBUG`, `@State private var cardHeld = (ProcessInfo.processInfo.environment["PI_TEST_COMPOSER"] ?? "").split(separator: ",").contains("late-card")`. Add `.task { if cardHeld { try? await Task.sleep(for: .seconds(3)); cardHeld = false } }` on the outer `VStack`, also inside `#if DEBUG`. When `cardHeld` is true, the seamed card is `nil`.

   Remove `ComposerBar.shown`, and use `composer` and `card` directly in `ComposerBar.body`. In `ThreadScreen.body`, compute `let (composer, card, readOnly) = ...` once. In DEBUG it is `seamed(thread.composer, thread.card, thread.readOnly)`, with `card` set to `nil` while `cardHeld`. Otherwise it is `(thread.composer, thread.card, thread.readOnly)`. Use these values for the card, for `ComposerBar(core:composer:card:)`, and for the `if let readOnly` branch with `ReadOnlyBox(core:readOnly:card:stale: composer.stale)`. This keeps `testComposerShowsStaleAndPending` working. The new tests can use `many-options`, `late-card` and `read-only`.

6. **Tests.** The four new tests go in `DemoTests+Composer.swift`, using the drag gestures from spikes 1 and 3. `testCardOptionsScrollSideways` is deleted: it swipes inside the card's own options, which no longer scroll, and the new card test replaces it. `testCardPendingSpinnerStaysInView` keeps its name. Its last assertion changes from "inside the composer" to "inside the transcript" (`app.element("transcript").frame.contains(spinner.frame)`). `testDemoApprovalIsReadAndAnswered` scrolls up through the transcript before it taps "Confirm". So before that tap it must bring the card back: swipe up on `app.scrollViews["transcript"]`, up to 10 times, until `app.buttons["card-option-0"].isHittable`.

## Risks / Trade-offs

- `LayoutTests.testControlsAreBigEnoughToTap` checks only the composer's buttons on the thread screen. The card's buttons are now covered by `testTranscriptControlsAreBigEnoughToTap`, which walks the demo-2 transcript buttons.
- `LayoutTests.testScreensDoNotOverlapOrClip` walks the thread-card screen. The card now sits in the scroll view, so it gets the probe's scroll-view clipping rules. The implementer runs it once (tasks 3.3).
- The screenshot of the thread with a card (`ScreenshotTests`) changes. It is not a check.
- TASK-360.34 also edits `ComposerBar.swift`. Whichever task merges second resolves the conflict: the card stays out of the composer.

## Review bar

The scenario checks prove, on the demo in the per-worktree simulator (one device type):

- a slow drag from the transcript into the keyboard closes the keyboard, and the same drag fails without the modifier (spike 1 control);
- the card is inside the transcript scroll view, not inside the composer, with no inner scroll view;
- with the keyboard open, the transcript stays at the bottom, so the last option is hittable without scrolling and sits above the composer;
- each of 10 options can be made hittable by scrolling the transcript, at least 44 points high, with the keyboard still open;
- scrolling up hides the card, and scrolling back down shows it;
- a card that arrives 3 seconds after the thread opens, while the keyboard is open, shows at the bottom with its last option hittable;
- on a read-only thread, the card is in the transcript above the read-only box, ticks, and the box's Send button shows below it;
- the existing card flows still work: answer, cancel, chevron, tick and untick.

They leave out, as an accepted risk:

- that the keyboard follows the finger during the drag (the animation). The check sees only that the keyboard closes;
- the smallest and the largest iPhone. The checks run on one simulator; spikes 1 to 4 passed on iPhone SE (2nd generation) and iPhone 18 Pro Max;
- that the core's real card arrival and real read-only flag reach the screen in this layout. The checks feed both through the debug seam (`late-card`, `read-only`), which sits after the core view, as the stale and pending seams already do;
- the card's look.

## Review round 1 spikes

Spike R1 ran on a copy of the PR branch in `/tmp/pinspike` (the real app, the real UI tests, an iPhone 18 Pro simulator on iOS 27). The copy had a debug switch to choose the pin, and it logged `ScrollGeometry`.

- **No pin:** `testCardIsTheLastItemOfTheTranscript` and `testLateCardShowsAtTheBottom` pass. `testReadOnlyThreadShowsTheCardInTheTranscript` fails 2 of 2 runs. On open, the content shrinks from the lazy estimate (3768) to 680. The offset then rests at the top (`visibleRect.maxY` 564), so the card is cut off.
- **The PR's pin (`offset + container >= content - 4`):** every test passes, but the pin fires only once, at that first shrink. At a true bottom, `visibleRect.maxY == contentSize.height`, yet `offset + container` is 168 points short (392 against 560), because of the top inset.
- **A correct bottom test (`visibleRect.maxY >= content - 1`) plus `proxy.scrollTo(endID, anchor: .bottom)`:** three tests fail. Each jump lands about 580 points short of the end, and the stack's height flips between 1094 and 1216, so the jumps repeat.
- **A correct bottom test plus `ScrollPosition.scrollTo(edge: .bottom)` (review fix R1.1):** the four card tests pass 2 of 2 runs. The drag, older-page, streaming, stale/pending, spinner and transcript touch-size tests also pass. In the reviewer's standalone repro (`/tmp/pi-pr195-pin.YN4j99/Pin.swift`, changed only to this pin), the last message stays visible when the keyboard opens (bottom 523, transcript ends at 551). Option 9 shows at 515 after the card arrives, and at 415 (transcript ends at 451) after the composer grows. That matches the no-pin control.

So decision 2's "no scroll code is added" no longer holds: the screen needs the edge pin of review fix R1.1.
