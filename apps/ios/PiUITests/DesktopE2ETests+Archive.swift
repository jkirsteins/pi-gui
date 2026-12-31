import XCTest

extension DesktopE2ETests {
    func testArchivedRowLeavesTheListAtOnce() throws {
        guard let payload = ProcessInfo.processInfo.environment["PI_E2E_PAYLOAD"], !payload.isEmpty else {
            XCTFail("PI_E2E_PAYLOAD is missing")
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

        var beta: String?
        let deadline = Date().addingTimeInterval(30)
        while beta == nil, Date() < deadline {
            beta = app.threadId(titled: "Beta")
            if beta == nil { Thread.sleep(forTimeInterval: 0.5) }
        }
        guard let beta else {
            XCTFail("the thread Beta shows")
            return
        }
        let row = app.element("thread-\(beta)-title")
        row.swipeLeft()
        let action = app.buttons["archive-\(beta)"]
        if action.waitForExistence(timeout: 5) { action.tap() }
        let confirm = app.buttons["Archive"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 10), "the question shows, because Beta is not done")
        XCTAssertTrue(row.exists, "the row stays while the question is open")
        confirm.tap()
        XCTAssertTrue(row.waitForNonExistence(timeout: 2), "the row leaves before the desktop answers")
        Thread.sleep(forTimeInterval: 12)
        XCTAssertFalse(row.exists, "the row stays away after the desktop archived the thread")
        XCTAssertTrue(alphaRow(app).exists, "the other row stays")
    }
}
