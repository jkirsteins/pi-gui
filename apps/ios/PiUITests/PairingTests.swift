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

    func testWaitingMessagesLeaveThePairingUnchanged() throws {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "sealed-notice", withExtension: "json"))
        let fixture = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = try XCTUnwrap(fixture["pairing"] as? String)
        app.launch()
        let pairing = app.staticTexts["test-pairing-entry"]
        waitFor(pairing) { $0.contains("me.kirsteins.pi.shared") }
        let pairingBefore = pairing.label
        let entry = app.staticTexts["test-waiting-entry"]
        waitForLabel(entry, equals: "none", timeout: 10)
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = nil

        func relaunch(messages: String?, group: String? = nil) {
            app.terminate()
            app.launchEnvironment["PI_TEST_WAITING_MESSAGES"] = messages
            app.launchEnvironment["PI_TEST_WAITING_GROUP"] = group
            app.launch()
            waitForLabel(pairing, equals: pairingBefore, timeout: 20)
        }
        let one = #"{"id":"m-1","thread":"t","text":"one","left":false}"#
        let two = #"{"id":"m-2","thread":"t","text":"two","left":false}"#
        let detail = app.staticTexts["banner-detail"]
        let value = try savedWaiting(of: XCTUnwrap(fixture["pairing"] as? String))

        relaunch(messages: value("\(one),\(two)"))
        waitForLabel(detail, equals: "2 messages send when connected.", timeout: 20)
        let saved = entry.label
        let parts = saved.components(separatedBy: " | ")
        XCTAssertEqual(parts.count, 3, saved)
        XCTAssertTrue(parts[0].hasSuffix("me.kirsteins.pi"), saved)
        XCTAssertEqual(parts[1], "after first unlock, this device only")

        relaunch(messages: value(one))
        waitForLabel(detail, equals: "1 message sends when connected.", timeout: 20)
        XCTAssertEqual(entry.label, saved, "the save replaced the value and kept the entry")
        relaunch(messages: nil)
        waitForLabel(detail, equals: "1 message sends when connected.", timeout: 20)
        XCTAssertEqual(entry.label, saved)

        relaunch(messages: value("\(one),\(two)"), group: "me.kirsteins.pi.unentitled")
        let store = app.staticTexts["test-waiting-store"]
        waitForLabel(store, equals: "save failed, load failed", timeout: 20)

        relaunch(messages: "")
        waitForLabel(entry, equals: "none", timeout: 10)
        waitForLabel(store, equals: "delete done, load no value", timeout: 10)
        let banner = app.staticTexts["banner-title"]
        waitFor(banner) { $0.hasPrefix("Connecting") || $0.hasPrefix("Reconnecting") }

        // An empty value forgets the pairing, so the next test starts unpaired.
        app.terminate()
        app.launchEnvironment["PI_TEST_WAITING_MESSAGES"] = nil
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = ""
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 20)
    }

    /// Wraps saved waiting messages in the value of the pairing that owns them.
    private func savedWaiting(of pairing: String) throws -> (String) -> String {
        let data = try XCTUnwrap(Data(base64Encoded: pairing))
        let credentials = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        let owner = try XCTUnwrap(credentials["phone_id"] as? String)
        return { messages in #"{"owner":"\#(owner)","messages":[\#(messages)]}"# }
    }

    private func waitFor(_ element: XCUIElement, until matches: (String) -> Bool) {
        let deadline = Date().addingTimeInterval(20)
        while Date() < deadline, !(element.exists && matches(element.label)) {
            Thread.sleep(forTimeInterval: 0.5)
        }
        XCTAssertTrue(element.exists && matches(element.label), element.exists ? element.label : "no element")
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
