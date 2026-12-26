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
        let transcript = app.scrollViews["transcript"]
        for _ in 0..<6 { transcript.swipeDown() }
        if keyboard {
            app.element("composer-field").tap()
            XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 10), "the keyboard opens")
        }
        let first = app.otherElements["message-0"]
        let banner = app.otherElements["banner"]
        XCTAssertTrue(banner.exists, "the banner shows")
        XCTAssertTrue(first.waitForExistence(timeout: 10), "the first item shows")
        if keyboard { XCTAssertTrue(app.keyboards.firstMatch.exists, "the keyboard is open while measuring") }
        let bottom = banner.frame.maxY
        XCTAssertLessThan(transcript.frame.minY, banner.frame.minY, "the transcript reaches under the banner")
        if !keyboard {
            XCTAssertGreaterThan(
                transcript.frame.maxY, app.element("composer-field").frame.minY,
                "the transcript reaches under the composer")
        }
        XCTAssertGreaterThanOrEqual(first.frame.minY, bottom - 0.5, "the first item starts below the banner")
        XCTAssertTrue(first.isHittable, "the first item can be tapped")
        if keyboard { XCTAssertTrue(app.keyboards.firstMatch.exists, "the keyboard is open when the drag starts") }
        let origin = app.coordinate(withNormalizedOffset: .zero)
        let start = origin.withOffset(
            CGVector(dx: transcript.frame.midX, dy: bottom + transcript.frame.height * 0.02))
        let before = first.frame.minY
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -80)))
        let moved = !first.exists || first.frame.minY < before - 30
        XCTAssertTrue(moved, "a drag from the top of the transcript scrolls it")
    }
}
