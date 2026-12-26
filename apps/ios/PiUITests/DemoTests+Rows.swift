import XCTest

extension DemoTests {
    // Brings a row on screen whatever the row order: the lazy list holds only rows on screen.
    func revealRow(_ app: XCUIApplication, id: String) {
        let title = app.element("thread-\(id)-title")
        if !title.exists { _ = title.waitForExistence(timeout: 2) }
        var swipes = 0
        while !title.isHittable, swipes < 18 {
            if swipes < 6 { app.swipeUp() } else { app.swipeDown() }
            swipes += 1
        }
        XCTAssertTrue(title.isHittable, "\(id) is on screen")
    }

    // Opens a writable thread and checks that the tap opened that thread.
    func openThread(_ app: XCUIApplication, id: String) {
        revealRow(app, id: id)
        let row = app.element("thread-\(id)-title")
        let title = row.label
        XCTAssertTrue(row.isHittable, "\(id) is on screen before the tap")
        row.tap()
        let bar = app.navigationBars[title]
        XCTAssertTrue(bar.exists || bar.waitForExistence(timeout: 10), "\(title) opened")
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
    }
}
