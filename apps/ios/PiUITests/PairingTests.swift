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

    func testFailedRandomnessDoesNotPair() {
        let payload =
            "PIR:AEDQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOCIJBEEQSCIJBEEQSCIJBEEQSCIG"
            + "OJXW63JNGEIHO4Z2F4XTCMRXFYYC4MBOGE5DS"
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_RANDOM_FAILS"] = "1"
        app.launch()
        let banner = app.staticTexts["banner-title"]
        waitForLabel(banner, equals: "Not paired", timeout: 20)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()
        let deadline = Date().addingTimeInterval(3)
        while Date() < deadline {
            XCTAssertEqual(banner.label, "Not paired", "the app must not start pairing without random bytes")
            if banner.label != "Not paired" { return }
            Thread.sleep(forTimeInterval: 0.1)
        }
        XCTAssertTrue(app.textFields["Pairing code"].exists)
    }
}
