import XCTest

@MainActor
final class GlassTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    func testTabsWhileTheDesktopIsUnreachable() throws {
        let app = XCUIApplication()
        try launchUnreachable(app)
        let bar = app.tabBars.firstMatch
        XCTAssertTrue(bar.waitForExistence(timeout: 10), "the tab bar shows")
        let threads = bar.buttons["Threads"]
        let settings = bar.buttons["Settings"]
        XCTAssertTrue(threads.exists && settings.exists, "Threads and Settings show")
        XCTAssertTrue(threads.isSelected, "Threads is selected")
        XCTAssertFalse(bar.buttons["Backlog"].exists, "no Backlog tab")
        XCTAssertFalse(app.buttons["new-thread"].exists, "no New thread button")
        XCTAssertFalse(app.tabBars.buttons["New thread"].exists, "no New thread tab")

        settings.tap()
        XCTAssertTrue(app.element("settings-connection").waitForExistence(timeout: 10))
        XCTAssertTrue(settings.isSelected, "Settings is selected")

        threads.tap()
        XCTAssertTrue(app.navigationBars["Threads"].waitForExistence(timeout: 10))
        XCTAssertTrue(threads.isSelected, "Threads is selected")
    }

    private func unreachableStatuses(_ app: XCUIApplication) -> Int {
        app.staticTexts.matching(
            NSPredicate(format: "label BEGINSWITH 'Connecting' OR label BEGINSWITH 'Reconnecting'")
        ).count
    }

    func testHeaderWhileTheDesktopIsUnreachable() throws {
        let app = XCUIApplication()
        try launchUnreachable(app)
        XCTAssertTrue(app.otherElements["banner"].exists, "the banner shows")
        let title = app.staticTexts["banner-title"].label
        let bar = app.navigationBars["Threads"]
        XCTAssertTrue(bar.staticTexts["Threads"].waitForExistence(timeout: 10))
        // The banner may move from Connecting to Reconnecting; the subtitle follows it.
        let deadline = Date().addingTimeInterval(10)
        var matched = false
        while Date() < deadline, !matched {
            let current = app.staticTexts["banner-title"].label
            matched = bar.staticTexts[current].exists
            if !matched { Thread.sleep(forTimeInterval: 0.25) }
        }
        XCTAssertTrue(matched, "the subtitle equals the banner title (\(title))")
    }

    func testTabsAndSplitOnIPad() throws {
        XCTAssertEqual(UIDevice.current.userInterfaceIdiom, .pad, "this test runs on an iPad simulator")
        XCUIDevice.shared.orientation = .landscapeLeft
        let app = XCUIApplication()
        try launchUnreachable(app)
        let threads = app.element("tab-threads")
        let settings = app.element("tab-settings")
        XCTAssertTrue(threads.waitForExistence(timeout: 10), "tab-threads shows")
        XCTAssertTrue(settings.exists, "tab-settings shows")
        XCTAssertTrue(threads.isSelected, "Threads is selected")
        XCTAssertTrue(app.staticTexts["Select a thread"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.otherElements["banner"].exists, "the banner shows")
        XCTAssertEqual(unreachableStatuses(app), 1, "the status shows once")

        settings.tap()
        XCTAssertTrue(app.element("settings-connection").waitForExistence(timeout: 10))
        threads.tap()
        XCTAssertTrue(app.staticTexts["Select a thread"].waitForExistence(timeout: 10))
    }
}
