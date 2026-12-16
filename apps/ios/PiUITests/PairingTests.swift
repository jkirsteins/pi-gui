import XCTest

@MainActor
final class PairingTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    func testPasteAndScanFeedPairing() {
        let app = XCUIApplication()
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 20)
        let field = app.textFields["Pairing code"]
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Pair"].exists)
        XCTAssertTrue(app.buttons["Scan QR code"].exists)
        XCTAssertTrue(app.buttons["Try demo"].exists)

        field.tap()
        field.typeText("not a code")
        app.buttons["Pair"].tap()
        waitForLabel(app.staticTexts["pairing-error"], equals: "This is not a pi-gui pairing code.", timeout: 10)
        XCTAssertTrue(app.textFields["Pairing code"].exists)

        app.terminate()
        app.launchEnvironment["PI_TEST_SCAN_RESULT"] = "still not a code"
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 20)
        XCTAssertFalse(app.staticTexts["pairing-error"].exists)
        app.buttons["Scan QR code"].tap()
        waitForLabel(app.staticTexts["pairing-error"], equals: "This is not a pi-gui pairing code.", timeout: 10)
        XCTAssertTrue(app.navigationBars["Scan QR code"].waitForNonExistence(timeout: 5), "the scanner closed")
        XCTAssertTrue(app.textFields["Pairing code"].exists)
    }
}
