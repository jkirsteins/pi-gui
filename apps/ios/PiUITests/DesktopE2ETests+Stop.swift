import XCTest

extension DesktopE2ETests {
    func testStopShowsStoppingAtOnce() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let payload = environment["PI_E2E_PAYLOAD"], let want = environment["PI_E2E_WANT_FILE"] else {
            XCTFail("the environment is missing")
            return
        }
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 30)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()
        XCTAssertTrue(alphaRow(app).waitForExistence(timeout: 180), "the thread Alpha shows after Allow")
        app.waitForStatus("Online", timeout: 30)
        alphaRow(app).tap()
        send(app, "hang")
        let stop = app.buttons["stop"]
        XCTAssertTrue(stop.waitForExistence(timeout: 60), "Stop shows while Alpha runs")
        ask("hold", want)
        stop.tap()
        waitForLabel(app.element("composer-running"), equals: "Stopping...", timeout: 2)
        XCTAssertTrue(stop.exists, "Stop stays in place")
        XCTAssertFalse(stop.isEnabled, "Stop is disabled while the thread stops")
        stop.tap()
        ask("release", want)
        XCTAssertTrue(
            app.element("composer-running").waitForNonExistence(timeout: 90),
            "the mark leaves once the desktop stopped the run")
        XCTAssertTrue(app.buttons["send"].waitForExistence(timeout: 10), "Send shows instead of Stop")
        XCTAssertFalse(stop.exists, "Stop is gone")
    }
}
