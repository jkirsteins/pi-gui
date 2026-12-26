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

        field.tap()
        field.typeText("not a code")
        app.buttons["Pair"].tap()
        waitForLabel(
            app.staticTexts["pairing-error"], equals: "This is not a pairing code from the desktop app.", timeout: 10)
        XCTAssertTrue(app.textFields["Pairing code"].exists)

        app.terminate()
        app.launchEnvironment["PI_TEST_SCAN_RESULT"] = "still not a code"
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 20)
        XCTAssertFalse(app.staticTexts["pairing-error"].exists)
        app.buttons["Scan QR code"].tap()
        waitForLabel(
            app.staticTexts["pairing-error"], equals: "This is not a pairing code from the desktop app.", timeout: 10)
        XCTAssertTrue(app.navigationBars["Scan QR code"].waitForNonExistence(timeout: 5), "the scanner closed")
        XCTAssertTrue(app.textFields["Pairing code"].exists)
    }

    func testOlderPairingMovesToTheSharedGroup() throws {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "sealed-notice", withExtension: "json"))
        let fixture = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = try XCTUnwrap(fixture["pairing"] as? String)
        app.launch()
        let group = app.staticTexts["test-pairing-group"]
        let deadline = Date().addingTimeInterval(20)
        while Date() < deadline, !(group.exists && group.label.hasSuffix("me.kirsteins.pi.shared")) {
            Thread.sleep(forTimeInterval: 0.5)
        }
        XCTAssertTrue(group.exists && group.label.hasSuffix("me.kirsteins.pi.shared"), "group: \(group.label)")
        let banner = app.staticTexts["banner-title"]
        XCTAssertTrue(banner.waitForExistence(timeout: 10))
        XCTAssertNotEqual(banner.label, "Not paired")
        XCTAssertFalse(app.textFields["Pairing code"].exists, "the app stays paired")

        // An empty value forgets the pairing, so the next test starts unpaired.
        app.terminate()
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = ""
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 20)
    }

    func testFailedMoveKeepsTheOlderPairing() throws {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "sealed-notice", withExtension: "json"))
        let fixture = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launchEnvironment["PI_TEST_KEYCHAIN_GROUP"] = "me.kirsteins.pi.unentitled"
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = try XCTUnwrap(fixture["pairing"] as? String)
        app.launch()
        assertStillPaired(app)

        app.terminate()
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = nil
        app.launch()
        assertStillPaired(app)

        app.terminate()
        app.launchEnvironment["PI_TEST_KEYCHAIN_GROUP"] = nil
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = ""
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 20)
    }

    private func assertStillPaired(_ app: XCUIApplication) {
        let banner = app.staticTexts["banner-title"]
        let deadline = Date().addingTimeInterval(20)
        while Date() < deadline {
            if banner.exists, banner.label.hasPrefix("Connecting") || banner.label.hasPrefix("Reconnecting") { break }
            Thread.sleep(forTimeInterval: 0.5)
        }
        XCTAssertTrue(banner.label.hasPrefix("Connecting") || banner.label.hasPrefix("Reconnecting"), banner.label)
        XCTAssertTrue(app.staticTexts["test-pairing-group"].label.hasSuffix("me.kirsteins.pi"))
        XCTAssertFalse(app.textFields["Pairing code"].exists, "the app stays paired")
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
