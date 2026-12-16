import XCTest

@MainActor
final class DesktopE2ETests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    private func alphaRow(_ app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Alpha'")).firstMatch
    }

    private func send(_ app: XCUIApplication, _ text: String) {
        XCTAssertTrue(app.buttons["Send"].waitForExistence(timeout: 30), "Send shows")
        let field = app.textFields["composer-field"]
        field.tap()
        field.typeText(text)
        app.buttons["Send"].tap()
    }

    func testPairsFollowsAndReconnects() throws {
        guard let payload = ProcessInfo.processInfo.environment["PI_E2E_PAYLOAD"], !payload.isEmpty else {
            XCTFail("PI_E2E_PAYLOAD is missing")
            return
        }
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launch()
        let banner = app.staticTexts["banner-title"]

        waitForLabel(banner, equals: "Not paired", timeout: 30)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()
        XCTAssertTrue(alphaRow(app).waitForExistence(timeout: 180), "the thread Alpha shows after Allow")
        waitForLabel(banner, equals: "Online", timeout: 30)

        alphaRow(app).tap()
        send(app, "from my phone")

        waitForLabel(banner, equals: "Desktop offline", timeout: 180)
        waitForLabel(banner, equals: "Online", timeout: 180)
        send(app, "after restart")
        Thread.sleep(forTimeInterval: 3)

        app.terminate()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launch()
        waitForLabel(banner, equals: "Online", timeout: 60)
        XCTAssertFalse(app.textFields["Pairing code"].exists, "no pairing after relaunch")
        XCTAssertTrue(alphaRow(app).waitForExistence(timeout: 10))
        alphaRow(app).tap()
        send(app, "after relaunch")

        waitForLabel(banner, equals: "Reconnecting (attempt 5)", timeout: 180)
        XCUIDevice.shared.press(.home)
        Thread.sleep(forTimeInterval: 1)
        app.activate()
        waitForLabel(banner, equals: "Reconnecting (attempt 6)", timeout: 4)
        let simulate = app.buttons["Simulate network change"]
        XCTAssertTrue(simulate.waitForExistence(timeout: 5))
        simulate.tap()
        waitForLabel(banner, equals: "Reconnecting (attempt 7)", timeout: 4)
    }
}
