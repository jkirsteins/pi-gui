import XCTest

@MainActor
final class StoreScreenshotTests: XCTestCase {
    private var folder = ""

    override func setUp() {
        continueAfterFailure = false
    }

    func testCaptureStoreScreens() throws {
        guard let directory = ProcessInfo.processInfo.environment["PI_SCREENSHOT_DIR"], !directory.isEmpty else {
            throw XCTSkip("PI_SCREENSHOT_DIR is not set")
        }
        folder = directory
        try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
        let app = XCUIApplication()
        app.launch()
        let demo = app.buttons["Try demo"]
        XCTAssertTrue(demo.waitForExistence(timeout: 20))
        demo.tap()
        waitForLabel(app.staticTexts["banner-title"], equals: "Demo", timeout: 10)
        let first = app.element("thread-demo-1-title")
        XCTAssertTrue(first.waitForExistence(timeout: 10))
        let isPhone = app.windows.element(boundBy: 0).frame.width < 700
        if isPhone { capturePhone(app) } else { captureTablet(app) }
    }

    private func capturePhone(_ app: XCUIApplication) {
        save("01-threads")
        open(app, "demo-1")
        XCTAssertTrue(app.buttons["stop"].waitForExistence(timeout: 10))
        save("02-streaming", after: 0.3)
        app.tapBack()
        open(app, "demo-2")
        XCTAssertTrue(app.staticTexts["card-heading"].waitForExistence(timeout: 10))
        save("03-approval")
        app.tapBack()
        open(app, "demo-3")
        showChart(app)
        save("04-reply")
    }

    private func captureTablet(_ app: XCUIApplication) {
        // The running thread streams only for a short time, so it opens first.
        open(app, "demo-1")
        XCTAssertTrue(app.buttons["stop"].waitForExistence(timeout: 10))
        save("02-streaming", after: 0.3)
        open(app, "demo-2")
        XCTAssertTrue(app.staticTexts["card-heading"].waitForExistence(timeout: 10))
        save("01-approval")
        open(app, "demo-3")
        showChart(app)
        save("03-reply")
    }

    private func open(_ app: XCUIApplication, _ id: String) {
        let row = app.element("thread-\(id)-title")
        XCTAssertTrue(row.waitForExistence(timeout: 10), "\(id) is listed")
        row.tap()
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
    }

    private func showChart(_ app: XCUIApplication) {
        let chart = app.element("image-file:/demo/slow-chart.png")
        var swipes = 0
        while !chart.waitForExistence(timeout: 1), swipes < 25 {
            app.scrollViews["transcript"].swipeDown()
            swipes += 1
        }
        XCTAssertTrue(chart.exists, "the chart shows")
        let deadline = Date().addingTimeInterval(30)
        while Date() < deadline, (chart.value as? String) != "loaded" {
            Thread.sleep(forTimeInterval: 0.25)
        }
        XCTAssertEqual(chart.value as? String, "loaded", "the chart is drawn")
    }

    // Saves the screen `after` seconds after the element it waited for appeared (2 by default, so animations
    // have ended). The streaming reply finishes within 2 seconds, so its shot is taken sooner.
    private func save(_ name: String, after delay: TimeInterval = 2) {
        Thread.sleep(forTimeInterval: delay)
        let path = "\(folder)/\(name).png"
        do {
            try XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: path))
        } catch {
            XCTFail("\(path): \(error)")
        }
    }
}
