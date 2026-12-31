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
        let url = try XCTUnwrap(
            Bundle(for: LayoutTests.self).url(forResource: "sealed-notice", withExtension: "json"))
        let fixture = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let saved = try savedWaiting(of: XCTUnwrap(fixture["pairing"] as? String))
        app.launchEnvironment["PI_TEST_WAITING_MESSAGES"] = saved(
            #"{"id":"m-1","thread":"t","text":"one","left":false},{"id":"m-2","thread":"t","text":"two","left":false}"#)
        try launchUnreachable(app)
        let bar = app.navigationBars["Threads"]
        let title = bar.staticTexts["Threads"].firstMatch
        let status = bar.staticTexts["banner-title"]
        let detail = app.staticTexts["banner-detail"]
        XCTAssertTrue(status.exists, "the status is in the bar")
        waitForLabel(detail, equals: "2 messages send when connected.", timeout: 10)
        XCTAssertFalse(app.otherElements["banner"].exists, "no banner")
        XCTAssertEqual(unreachableStatuses(app), 1)
        // The title's top, then the distance to the status and from the status to the detail.
        let gaps: @MainActor () -> [CGFloat] = {
            let top = title.frame.minY
            let middle = status.frame.minY
            return [top, middle - top, detail.frame.minY - middle]
        }
        let rest = gaps()
        XCTAssertGreaterThan(rest[1], 0)
        XCTAssertGreaterThan(rest[2], 0)
        var readings: [[CGFloat]] = []
        let timer = Timer(timeInterval: 1, repeats: true) { _ in
            MainActor.assumeIsolated { readings.append(gaps()) }
        }
        RunLoop.main.add(timer, forMode: .common)
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        start.press(
            forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: 300)), withVelocity: 600,
            thenHoldForDuration: 5)
        timer.invalidate()
        print("TXT rest", rest, "held", readings)
        XCTAssertTrue(
            readings.contains { $0[0] >= rest[0] + 60 && abs($0[1] - rest[1]) <= 2 && abs($0[2] - rest[2]) <= 2 },
            "they move together: \(rest) \(readings)")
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
