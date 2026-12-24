import XCTest

extension DemoTests {
    func testThreadRowsArchiveBySwipeAndLongPress() {
        let app = launchDemo()
        let finished = app.element("thread-demo-17")
        XCTAssertTrue(finished.waitForExistence(timeout: 10))
        finished.swipeLeft()
        let archive = app.buttons["archive-demo-17"]
        XCTAssertTrue(archive.waitForExistence(timeout: 10))
        archive.tap()
        XCTAssertFalse(app.sheets.firstMatch.exists, "a finished thread asks nothing")
        XCTAssertFalse(app.alerts.firstMatch.exists, "a finished thread asks nothing")
        XCTAssertTrue(finished.waitForNonExistence(timeout: 10), "the finished row leaves the list")

        let open = app.element("thread-demo-4")
        XCTAssertTrue(open.waitForExistence(timeout: 10))
        open.press(forDuration: 1.0)
        let menu = app.buttons["archive-menu-demo-4"]
        XCTAssertTrue(menu.waitForExistence(timeout: 10))
        menu.tap()
        XCTAssertTrue(
            app.staticTexts["Archive \"Update dependencies\"? It is not done."].waitForExistence(timeout: 10),
            "the dialog asks first")
        // From a context menu the dialog is a popover without a Cancel button; a tap outside cancels it.
        let cancel = app.buttons["Cancel"]
        if cancel.exists {
            cancel.tap()
        } else {
            app.element("PopoverDismissRegion").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95)).tap()
        }
        XCTAssertTrue(open.waitForExistence(timeout: 10), "Cancel keeps the row")

        open.swipeLeft()
        let swipe = app.buttons["archive-demo-4"]
        XCTAssertTrue(swipe.waitForExistence(timeout: 10))
        swipe.tap()
        let confirm = app.sheets.buttons["Archive"].firstMatch
        XCTAssertTrue(confirm.waitForExistence(timeout: 10), "the dialog asks first")
        confirm.tap()
        XCTAssertTrue(open.waitForNonExistence(timeout: 10), "Archive removes the row")

        let merged = app.element("thread-demo-18")
        XCTAssertTrue(merged.waitForExistence(timeout: 10))
        let start = merged.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5))
        let end = merged.coordinate(withNormalizedOffset: CGVector(dx: -0.3, dy: 0.5))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .fast, thenHoldForDuration: 0)
        XCTAssertFalse(app.sheets.firstMatch.exists, "a finished thread asks nothing")
        XCTAssertTrue(merged.waitForNonExistence(timeout: 10), "a full swipe archives the row")
    }
}
