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

    func testSentAndFailedMessagesShowInTheTranscript() throws {
        let app = try launchOnline()
        app.element("thread-idle-1").tap()
        let field = app.element("composer-field")
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        XCTAssertTrue(app.element("message-5").waitForExistence(timeout: 10))
        let failed = app.element("failed-message")

        send("hold me", app)
        let label = app.staticTexts["waiting-label"]
        XCTAssertTrue(label.waitForExistence(timeout: 2), "the held message shows before its answer")
        XCTAssertEqual(label.label, "Sending")
        XCTAssertTrue(app.element("message-6").waitForExistence(timeout: 10))
        XCTAssertTrue(label.waitForNonExistence(timeout: 10), "the mark is gone")
        XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label == %@", "hold me")).count, 1)

        send("refuse me", app)
        XCTAssertTrue(failed.waitForExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts["failed-label"].label, "Failed to send")
        XCTAssertEqual(app.staticTexts["failed-reason"].label, "No API key")
        assertComposer(field, holds: "")
        app.buttons["failed-retry"].tap()
        XCTAssertTrue(app.element("message-7").waitForExistence(timeout: 10))
        XCTAssertTrue(failed.waitForNonExistence(timeout: 10))
        XCTAssertTrue(label.waitForNonExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label == %@", "refuse me")).count, 1)

        send("change me", app)
        XCTAssertTrue(failed.waitForExistence(timeout: 10))
        app.buttons["failed-edit"].tap()
        XCTAssertTrue(failed.waitForNonExistence(timeout: 10), "the row is gone")
        assertComposer(field, holds: "change me")
    }

    private func send(_ text: String, _ app: XCUIApplication) {
        let field = app.element("composer-field")
        field.tap()
        field.typeText(text)
        app.buttons["send"].tap()
    }

    private func assertComposer(_ field: XCUIElement, holds text: String) {
        let value = field.value as? String ?? ""
        XCTAssertEqual(value == field.placeholderValue ? "" : value, text, "the composer's text")
    }
}
