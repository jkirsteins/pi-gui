import XCTest

// Runs against the fake desktop that `ios.mjs test` starts (crates/pi-remote-node/examples/fake_desktop.rs).
@MainActor
final class FakeDesktopTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    private func launchOnline() throws -> XCUIApplication {
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = try XCTUnwrap(
            ProcessInfo.processInfo.environment["PI_FAKE_DESKTOP_PAIRING"],
            "run this test with node apps/ios/scripts/ios.mjs test")
        forgetPairingAfterTest()
        app.launch()
        app.waitForStatus("Online", timeout: 20)
        return app
    }

    func testTheSubtitleShowsTheMark() throws {
        let app = try launchOnline()
        for (id, title, mark) in [
            ("running", "Running thread", "Running"), ("waiting", "Waiting thread", "Needs you"),
        ] {
            app.element("thread-\(id)").tap()
            let bar = app.navigationBars[title]
            XCTAssertTrue(bar.waitForExistence(timeout: 10), "\(title) opens")
            XCTAssertTrue(bar.staticTexts[mark].waitForExistence(timeout: 10), "the subtitle is \(mark)")
            app.tapBack()
        }
    }

    private func assertSubtitle(_ app: XCUIApplication, thread id: String, title: String, _ mark: String) {
        app.element("thread-\(id)-title").tap()
        let bar = app.navigationBars[title]
        XCTAssertTrue(bar.waitForExistence(timeout: 10), "\(title) opens")
        XCTAssertTrue(bar.staticTexts[mark].waitForExistence(timeout: 10), "the subtitle is \(mark)")
        app.tapBack()
    }

    private func waitForMark(_ app: XCUIApplication, _ id: String, _ label: String) {
        waitForLabel(app.element("thread-\(id)-mark"), equals: label, timeout: 10)
    }

    // A drag to the right that starts on the row, `distance` points long.
    private func drag(_ row: XCUIElement, right distance: CGFloat) {
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
            .withOffset(CGVector(dx: 10, dy: 0))
        start.press(
            forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: distance, dy: 0)),
            withVelocity: .slow, thenHoldForDuration: 0.1)
    }

    // A row with no leading action has nothing to take the gesture, so the swipe may open the thread.
    private func swipeRightWithNoAction(_ app: XCUIApplication, _ id: String, title: String) {
        app.element("thread-\(id)").swipeRight()
        XCTAssertFalse(app.buttons["pause-\(id)"].waitForExistence(timeout: 2), "\(title) has no action")
        if app.navigationBars[title].exists { app.tapBack() }
        XCTAssertTrue(app.element("thread-\(id)").waitForExistence(timeout: 10), "the list shows")
    }

    func testARowPausesAndResumes() throws {
        let app = try launchOnline()
        let row = app.element("thread-running")
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        drag(row, right: row.frame.width - 20)
        waitForMark(app, "running", "Paused")
        XCTAssertTrue(app.navigationBars["Threads"].exists, "the thread list still shows")
        assertSubtitle(app, thread: "running", title: "Running thread", "Paused")

        drag(row, right: 100)
        let resume = app.buttons["pause-running"]
        XCTAssertTrue(resume.waitForExistence(timeout: 5), "the button shows")
        XCTAssertEqual(resume.label, "Resume")
        resume.tap()
        waitForMark(app, "running", "Running")

        app.element("thread-running-title").press(forDuration: 1)
        let pause = app.buttons["pause-menu-running"]
        XCTAssertTrue(pause.waitForExistence(timeout: 5), "the menu shows")
        XCTAssertEqual(pause.label, "Pause")
        pause.tap()
        waitForMark(app, "running", "Paused")

        swipeRightWithNoAction(app, "idle-1", title: "Thread 1")
        app.element("thread-idle-1-title").swipeLeft()
        XCTAssertTrue(app.buttons["archive-idle-1"].waitForExistence(timeout: 5), "Archive stays")
    }

    func testPausingAndDiskPausedThreadsShowTheirMarks() throws {
        let app = try launchOnline()
        waitForMark(app, "idle-2", "Pausing")
        waitForMark(app, "idle-3", "Paused, disk almost full")
        assertSubtitle(app, thread: "idle-2", title: "Thread 2", "Pausing")
        assertSubtitle(app, thread: "idle-3", title: "Thread 3", "Paused, disk almost full")

        swipeRightWithNoAction(app, "idle-2", title: "Thread 2")
        drag(app.element("thread-idle-3"), right: 100)
        let button = app.buttons["pause-idle-3"]
        XCTAssertTrue(button.waitForExistence(timeout: 5), "the button shows")
        XCTAssertEqual(button.label, "Resume anyway")
    }

    func testTheLargeTitleShrinksOnScroll() throws {
        let app = try launchOnline()
        let title = app.navigationBars["Threads"].staticTexts["Threads"]
        let large = title.frame.height
        XCTAssertGreaterThan(large, 30, "the title starts large")
        app.swipeUp()
        XCTAssertTrue(title.exists, "the title stays in the bar")
        XCTAssertLessThan(title.frame.height, large * 0.7, "the title shrinks")
    }

    func testASentMessageShowsInTheThread() throws {
        let app = try launchOnline()
        app.element("thread-idle-1").tap()
        let field = app.element("composer-field")
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        let last = app.element("message-5")
        XCTAssertTrue(last.waitForExistence(timeout: 10))
        let message = app.element("message-6")
        XCTAssertFalse(message.exists)
        field.tap()
        field.typeText("from my phone")
        app.buttons["send"].tap()
        XCTAssertTrue(message.waitForExistence(timeout: 10), "the message shows")
        XCTAssertTrue(message.staticTexts["from my phone"].exists)
        XCTAssertGreaterThanOrEqual(message.frame.minY, last.frame.maxY, "it is the last message")
        XCTAssertLessThanOrEqual(message.frame.maxY, app.element("composer").frame.minY, "it is above the composer")
        let left = try XCTUnwrap(field.value as? String, "the composer's text is readable")
        XCTAssertTrue(left.isEmpty || left == field.placeholderValue, "the composer is empty, not \"\(left)\"")
    }
}
