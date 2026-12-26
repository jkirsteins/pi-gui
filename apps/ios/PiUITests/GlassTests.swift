import XCTest

@MainActor
final class GlassTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    private func launchDemo(environment: [String: String] = [:]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchEnvironment.merge(environment) { _, new in new }
        app.launch()
        let demo = app.buttons["Try demo"]
        XCTAssertTrue(demo.waitForExistence(timeout: 20))
        demo.tap()
        return app
    }

    private func threadRow(_ app: XCUIApplication, _ title: String) -> XCUIElement {
        let ids = [
            "Fix the contact form": "demo-3", "Add an offline banner": "demo-1",
            "Approve the dark mode design": "demo-2",
        ]
        return app.element("thread-\(ids[title] ?? "")-title")
    }

    private func openThread(_ app: XCUIApplication, titled title: String) {
        let row = threadRow(app, title)
        XCTAssertTrue(row.waitForExistence(timeout: 10), "the row \(title) shows")
        row.tap()
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
    }

    func testTabsSwitchAndHideInAThread() {
        let app = launchDemo()
        let bar = app.tabBars.firstMatch
        XCTAssertTrue(bar.waitForExistence(timeout: 10), "the tab bar shows")
        let threads = bar.buttons["Threads"]
        let backlog = bar.buttons["Backlog"]
        let settings = bar.buttons["Settings"]
        XCTAssertTrue(threads.exists && backlog.exists && settings.exists, "the three tabs show")
        XCTAssertTrue(threads.isSelected, "Threads is selected")
        let newThread = app.buttons["new-thread"]
        XCTAssertTrue(newThread.waitForExistence(timeout: 10), "the New thread button shows")
        XCTAssertGreaterThan(newThread.frame.minX, settings.frame.minX, "New thread lies right of Settings")

        settings.tap()
        XCTAssertTrue(app.element("settings-connection").waitForExistence(timeout: 10))
        XCTAssertTrue(settings.isSelected, "Settings is selected")

        backlog.tap()
        XCTAssertTrue(app.navigationBars["pi-gui"].waitForExistence(timeout: 10), "the backlog title shows")
        XCTAssertTrue(app.element("backlog-row-TASK-12").waitForExistence(timeout: 10))

        newThread.tap()
        let field = app.element("new-thread-field")
        XCTAssertTrue(field.waitForExistence(timeout: 10), "the New thread sheet opens")
        let top = app.navigationBars.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        top.press(forDuration: 0.1, thenDragTo: top.withOffset(CGVector(dx: 0, dy: 700)))
        XCTAssertTrue(field.waitForNonExistence(timeout: 10), "the sheet closes")
        XCTAssertTrue(backlog.isSelected, "Backlog is still selected")

        threads.tap()
        openThread(app, titled: "Fix the contact form")
        XCTAssertFalse(settings.exists && settings.isHittable, "the tab bar hides in a thread")
        app.tapBack()
        XCTAssertTrue(settings.waitForExistence(timeout: 10))
        XCTAssertTrue(settings.isHittable, "the tab bar is back")

        app.terminate()
        let off = launchDemo(environment: ["PI_TEST_BACKLOG": "off"])
        XCTAssertTrue(off.tabBars.buttons["Settings"].waitForExistence(timeout: 10))
        XCTAssertTrue(off.tabBars.buttons["Threads"].exists)
        XCTAssertFalse(off.tabBars.buttons["Backlog"].exists, "no Backlog tab when the backlog is not offered")
    }

    func testTabsAndSplitOnIPad() {
        XCTAssertEqual(UIDevice.current.userInterfaceIdiom, .pad, "this test runs on an iPad simulator")
        XCUIDevice.shared.orientation = .landscapeLeft
        let app = launchDemo()
        for identifier in ["tab-threads", "tab-backlog", "tab-settings", "new-thread"] {
            XCTAssertTrue(app.element(identifier).waitForExistence(timeout: 10), "\(identifier) shows")
        }
        XCTAssertTrue(app.element("tab-threads").isSelected, "Threads is selected")
        XCTAssertTrue(app.staticTexts["Select a thread"].waitForExistence(timeout: 10))
        XCTAssertTrue(threadRow(app, "Fix the contact form").exists)

        threadRow(app, "Fix the contact form").tap()
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
        XCTAssertTrue(threadRow(app, "Add an offline banner").exists, "the list stays beside the thread")

        app.element("tab-settings").tap()
        XCTAssertTrue(app.element("settings-connection").waitForExistence(timeout: 10))
        app.element("tab-threads").tap()
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
    }

    func testHeadersShowTheStatus() {
        let app = launchDemo()
        let bar = app.navigationBars["Threads"]
        XCTAssertTrue(bar.staticTexts["Threads"].waitForExistence(timeout: 10))
        XCTAssertTrue(bar.staticTexts["Demo"].waitForExistence(timeout: 10))
        // The demo's running thread runs only for a short time, so it is opened first.
        openThread(app, titled: "Add an offline banner")
        XCTAssertTrue(app.navigationBars["Add an offline banner"].staticTexts["Running"].waitForExistence(timeout: 10))
        app.tapBack()

        let before = bar.frame.height
        let list = app.collectionViews.firstMatch
        list.swipeUp()
        list.swipeUp()
        XCTAssertLessThanOrEqual(bar.frame.height, before - 20, "the large title collapses")
        for _ in 0..<4 { list.swipeDown() }

        openThread(app, titled: "Approve the dark mode design")
        let approve = app.navigationBars["Approve the dark mode design"]
        XCTAssertTrue(approve.staticTexts["Needs you"].waitForExistence(timeout: 10))
    }

    func testListBannerShowsOnlyWhenNotOnline() {
        let app = launchDemo()
        waitForLabel(app.staticTexts["banner-title"], equals: "Demo", timeout: 10)
        XCTAssertTrue(app.otherElements["banner"].exists, "the demo shows the banner")
        app.terminate()

        let online = launchDemo(environment: ["PI_TEST_BANNER": "online", "PI_TEST_SEAMS": "1"])
        XCTAssertTrue(threadRow(online, "Fix the contact form").waitForExistence(timeout: 10))
        XCTAssertFalse(online.otherElements["banner"].exists, "an online list shows no banner")
        XCTAssertTrue(online.navigationBars["Threads"].staticTexts["Online"].exists)
        XCTAssertTrue(online.buttons["Simulate network change"].exists, "the seam still shows")
        threadRow(online, "Fix the contact form").tap()
        XCTAssertTrue(online.otherElements["banner"].waitForExistence(timeout: 10))
        waitForLabel(online.staticTexts["banner-title"], equals: "Online", timeout: 10)
    }
}
