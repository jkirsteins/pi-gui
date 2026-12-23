## Context

`RootView` adds the connection banner to the thread screen with `.safeAreaInset(edge: .top, spacing: 0) { banner }`, inside the `NavigationStack`'s `navigationDestination`. `ThreadScreen` is a `VStack` whose first child is the transcript `ScrollView`.

## Root cause (spikes)

All spikes ran in a throwaway clone at `/tmp/banner-spike` on its own `pi-ios-test` simulator (iPhone, 402 x 874 points), with a probe UI test that logs element frames.

1. Current code. The transcript scroll view's frame is `(0, 0, 402, 742)`: it starts at the window's top, under the status bar, the navigation bar (y 62 to 116) and the banner (y 116 to about 167). SwiftUI lets a scroll view that touches the top safe area extend under it. It turns the safe area, including the banner's inset, into a content inset. So at the scroll top the first item (`message-0`) sits at y 183.67 and is visible. But all content that scrolls up passes under the banner and is hidden there, and a touch on y 116 to 167 hits the banner, not the scroll view. A UI test that drags from a point near the top of the `transcript` element lands on the navigation bar or the banner. The inset does apply inside `navigationDestination`; the problem is that the scroll view lies under it. With the keyboard open the frame is still `(0, 0, ...)`.
2. Fix: the destination becomes `VStack(spacing: 0) { banner; ThreadScreen(...) }.background(Theme.Palette.main)`. The transcript frame becomes `(0, 167.67, 402, 574.33)` with the keyboard closed and `(0, 167.67, 402, 202.67)` with the keyboard open. `message-0` stays at y 183.67 and is hittable. Scrolled content is clipped at the banner's bottom edge. A screenshot with the keyboard open shows the banner directly under the navigation bar and the transcript below it.
3. Red and green. The two tests in Decision 3 fail on the current code with `("0.0") is less than ("167.16666666666666") - the transcript starts below the banner`, and pass with the fix.
4. Regression. `PiUITests/LayoutTests/testScreensDoNotOverlapOrClip` passes with the fix.
5. The thread list's `List` has the same frame `(0, 0, 402, 874)` under the same inset, so the same fix would apply there. The pairing screen's `Form` uses the same inset. Neither is in scope (see Non-goals).
6. The banner always shows. `AppView.banner` in `crates/pi-remote-core/src/view.rs` is a `BannerView`, not an optional. So the case "no banner" cannot happen, and this change has no scenario for it.

## Goals / Non-goals

Goals: the banner takes its own space on the thread screen; the transcript starts below it, with the keyboard closed and open.

Non-goals:

- The thread list and the pairing screen keep `.safeAreaInset` and their layout. No one reported a problem there, and each would need its own check.
- `ThreadScreen.swift` stays unchanged. Open PR #195 edits it.
- The UI test workarounds in PR #195 (drag from 0.45 of the transcript height, option rows dragged below y 180) stay. They live in an unmerged PR.
- The `topChrome` shelter in `PiUITests/LayoutProbe.swift` stays. It is harmless after the fix.

## Decisions

### Decision 1: The banner sits in a VStack above the thread screen

In `apps/ios/Pi/Views/RootView.swift`, replace the destination body

```swift
ThreadScreen(core: core, thread: thread)
    .safeAreaInset(edge: .top, spacing: 0) { banner }
```

with

```swift
VStack(spacing: 0) {
    banner
    ThreadScreen(core: core, thread: thread)
}
.background(Theme.Palette.main)
```

The `.navigationTitle` modifiers inside `ThreadScreen` still reach the navigation bar. The background fills the area behind the navigation bar, because `.background` ignores the safe area.

Alternative rejected: keep the inset and add padding or `contentMargins` to the scroll view. The scroll view would still lie under the banner, so touches there would still miss it.

### Decision 2: The banner container has the identifier `banner`

In `apps/ios/Pi/Views/BannerBar.swift`, after `.background(background)` add:

```swift
.accessibilityElement(children: .contain)
.accessibilityIdentifier("banner")
```

`children: .contain` keeps the child identifiers `banner-title` and `banner-detail`, which other tests use. Without it the container's identifier would replace them.

### Decision 3: The UI tests

Create `apps/ios/PiUITests/BannerLayoutTests.swift` with exactly this content. It ran green with the fix and red without it in the spike.

```swift
import XCTest

@MainActor
final class BannerLayoutTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    func testFirstItemBelowBanner() {
        assertFirstItemBelowBanner(keyboard: false)
    }

    func testFirstItemBelowBannerWithKeyboard() {
        assertFirstItemBelowBanner(keyboard: true)
    }

    private func assertFirstItemBelowBanner(keyboard: Bool) {
        let app = XCUIApplication()
        app.launch()
        app.buttons["Try demo"].tap()
        waitForLabel(app.staticTexts["banner-title"], equals: "Demo", timeout: 20)
        app.element("thread-demo-2-title").tap()
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
        if keyboard {
            app.element("composer-field").tap()
            XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 10), "the keyboard opens")
        }
        let transcript = app.scrollViews["transcript"]
        for _ in 0..<6 { transcript.swipeDown() }
        let first = app.otherElements["message-0"]
        let banner = app.otherElements["banner"]
        XCTAssertTrue(banner.exists, "the banner shows")
        XCTAssertTrue(first.waitForExistence(timeout: 10), "the first item shows")
        let bottom = banner.frame.maxY
        XCTAssertGreaterThanOrEqual(transcript.frame.minY, bottom - 0.5, "the transcript starts below the banner")
        XCTAssertGreaterThanOrEqual(first.frame.minY, bottom - 0.5, "the first item starts below the banner")
        XCTAssertTrue(first.isHittable, "the first item can be tapped")
        let start = transcript.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.02))
        let before = first.frame.minY
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -80)))
        let moved = !first.exists || first.frame.minY < before - 30
        XCTAssertTrue(moved, "a drag from the top of the transcript scrolls it")
    }
}
```

"Gone or higher": with the keyboard open the visible transcript is about 200 points tall, and the drag's momentum scrolls far enough that the lazy stack drops `message-0`. In the spike that happened. Both outcomes mean the transcript scrolled.

### Decision 4: The layout requirement drops the transcript allowance

The requirement "Screens do not overlap, clip or have small controls" said transcript content MAY scroll under the navigation bar and the banner. After the fix it does not, so the sentence now names only the thread list. Its scenario and check stay the same.

### Decision 5: The thread list's New thread button meets 44 points

On base branch `jk` the thread list's "New thread" toolbar button is 30.7 x 36 points, so `LayoutTests/testControlsAreBigEnoughToTap` fails before this change. That check is part of the modified requirement's scenario. In `apps/ios/Pi/Views/ThreadListView.swift`, add `.minTouchTarget()` to that `Button`, before `.accessibilityLabel("New thread")`. This changes only the button's touch area, not the list's layout. The existing scenario covers it; no new scenario.

## Risks / Trade-offs

- After PR #195 merges, its drag workarounds still work but are no longer needed. Removing them is a separate task.
- The area behind the navigation bar on the thread screen now shows `Theme.Palette.main` rather than scrolled transcript content. The navigation bar no longer changes look when the transcript scrolls.

## Review bar

The checks prove, on one simulator size, in light mode, in the demo thread "Approve the dark mode design": the transcript's frame and its first item start at or below the banner's bottom edge, the first item is hittable, and a drag from the top of the transcript scrolls it, with the keyboard closed and open. `pnpm check:ios` and the warnings-as-errors build of `ios.mjs test` prove the guardrails.

Not verified, accepted risk: other device sizes and orientations, dark mode, the banner's look and colors, the area behind the navigation bar, banners with a longer detail text, the thread list and the pairing screen, and animation during the keyboard's opening.
