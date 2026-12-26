import XCTest

extension DemoTests {
    /// Scrolls the lazy list until the element is built, down first and then back up.
    private func reveal(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        let element = app.element(id)
        var swipes = 0
        while !element.exists, swipes < 6 {
            app.swipeUp()
            swipes += 1
        }
        swipes = 0
        while !element.exists, swipes < 12 {
            app.swipeDown()
            swipes += 1
        }
        return element
    }

    private func checkApprovedLines(_ app: XCUIApplication) {
        XCTAssertEqual(
            reveal(app, "thread-demo-9-merge-status").label, "Approved for merge - waiting for CI")
        XCTAssertGreaterThanOrEqual(
            app.element("thread-demo-9-merge-status").frame.minY,
            app.element("thread-demo-9-title").frame.maxY)
        XCTAssertEqual(
            reveal(app, "thread-demo-5-merge-status").label, "Approved for merge - 2 of 2 in queue")
        XCTAssertEqual(
            reveal(app, "thread-demo-1-merge-status").label, "Approved for merge - fixing CI")
        XCTAssertTrue(reveal(app, "thread-demo-2-title").exists)
        XCTAssertFalse(app.element("thread-demo-2-merge-status").exists)
    }

    private func checkThreadStatus(_ app: XCUIApplication) {
        let status = app.element("merge-queue-status")
        XCTAssertTrue(status.waitForExistence(timeout: 10))
        XCTAssertTrue(status.staticTexts["demo/pi-gui into jk"].exists)
        XCTAssertTrue(status.staticTexts["Approved for merge - waiting for CI"].exists)
        XCTAssertTrue(status.staticTexts["Head"].exists)
        XCTAssertTrue(app.buttons["merge-queue-leave"].exists)
        XCTAssertLessThan(status.frame.maxY, app.textFields["composer-field"].frame.minY)
    }

    func testMergeQueueShowsOpensLeavesAndResumes() {
        let app = launchDemo()
        let section = app.element("merge-queue")
        XCTAssertTrue(section.waitForExistence(timeout: 10))
        let firstHeader = app.element("project-menu-demo-pi-gui")
        if firstHeader.exists {
            XCTAssertLessThan(section.frame.minY, firstHeader.frame.minY)
        }
        let active = app.element("merge-lane-demo/pi-gui:jk")
        let paused = app.element("merge-lane-demo/website:main")
        XCTAssertEqual(active.label, "demo/pi-gui into jk")
        XCTAssertEqual(paused.label, "demo/website into main")

        let head = app.element("merge-row-demo-9")
        let waiting = app.element("merge-row-demo-5")
        let fixing = app.element("merge-row-demo-1")
        for row in [head, waiting, fixing] { XCTAssertTrue(row.waitForExistence(timeout: 10)) }
        XCTAssertTrue(head.label.contains("Write the release notes"))
        XCTAssertTrue(head.label.contains("Waiting for CI"))
        XCTAssertTrue(waiting.label.contains("Waiting for its turn"))
        XCTAssertTrue(fixing.label.contains("Fixing CI"))
        XCTAssertLessThan(head.frame.minY, waiting.frame.minY)
        XCTAssertLessThan(waiting.frame.minY, fixing.frame.minY)
        XCTAssertEqual(app.element("merge-lane-demo/pi-gui:jk-activity").label, "Active")
        XCTAssertTrue(paused.staticTexts["Paused after 3 ejects in a row"].exists)
        XCTAssertTrue(app.buttons["merge-lane-demo/website:main-resume"].exists)

        checkApprovedLines(app)

        let top = reveal(app, "merge-row-demo-9")
        XCTAssertTrue(top.exists)
        top.tap()
        checkThreadStatus(app)
        app.tapBack()

        let leave = reveal(app, "merge-row-demo-5-leave")
        XCTAssertTrue(leave.waitForExistence(timeout: 10))
        leave.tap()
        XCTAssertTrue(app.element("merge-row-demo-5").waitForNonExistence(timeout: 10))
        XCTAssertTrue(app.element("thread-demo-5-merge-status").waitForNonExistence(timeout: 10))

        reveal(app, "merge-lane-demo/website:main-resume").tap()
        XCTAssertTrue(app.element("merge-lane-demo/website:main").waitForNonExistence(timeout: 10))
    }
}
