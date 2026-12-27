import XCTest

@MainActor
final class SettingsTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    private func openSettings(_ app: XCUIApplication) {
        let tab = app.tabBars.buttons["Settings"]
        XCTAssertTrue(tab.waitForExistence(timeout: 10), "the Settings tab shows")
        tab.tap()
        XCTAssertTrue(app.element("settings-connection").waitForExistence(timeout: 10))
    }

    func testSettingsShowTheState() throws {
        let app = XCUIApplication()
        try app.launchUnreachable()
        openSettings(app)
        let connection = app.staticTexts["settings-connection"].label
        XCTAssertTrue(
            connection.hasPrefix("Connecting") || connection.hasPrefix("Reconnecting"), "connection: \(connection)")
        XCTAssertEqual(app.staticTexts["settings-notifications"].label, "Not asked yet")
        XCTAssertEqual(app.staticTexts["settings-version"].label, "1.0")
        XCTAssertEqual(app.staticTexts["settings-build"].label, "1")
        let git = app.staticTexts["settings-git"].label
        XCTAssertNotNil(git.range(of: "^[0-9a-f]{7}$", options: .regularExpression), "git: \(git)")
        let protocolText = app.staticTexts["settings-protocol"].label
        XCTAssertTrue(protocolText.hasPrefix("1 to "), "protocol: \(protocolText)")
        XCTAssertFalse(protocolText.contains("session"), "protocol: \(protocolText)")

        let controls = [
            "connection": app.staticTexts["settings-connection"],
            "notifications": app.buttons["settings-open-ios-settings"],
            "unpair": app.buttons["settings-unpair"],
        ]
        for (name, control) in controls {
            let row = app.element("settings-\(name)-row")
            XCTAssertTrue(row.exists, "the \(name) row shows")
            let title = row.descendants(matching: .any)["settings-\(name)-title"]
            let caption = row.descendants(matching: .any)["settings-\(name)-caption"]
            XCTAssertTrue(title.exists && caption.exists, "the \(name) row holds a title and a caption")
            XCTAssertTrue(control.exists, "the \(name) control shows")
            XCTAssertGreaterThanOrEqual(
                control.frame.minX, title.frame.maxX, "the \(name) control lies right of its title")
        }

        app.buttons["settings-open-ios-settings"].tap()
        let preferences = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        XCTAssertTrue(preferences.wait(for: .runningForeground, timeout: 15), "the Settings app opens")
    }

    func testUnpairAsksAndShowsPairing() throws {
        let app = XCUIApplication()
        try app.launchUnreachable()
        openSettings(app)
        app.buttons["settings-unpair"].tap()
        let unpair = app.buttons.matching(
            NSPredicate(format: "label == 'Unpair' AND identifier != 'settings-unpair'")
        ).firstMatch
        let cancel = app.buttons["Cancel"]
        XCTAssertTrue(unpair.waitForExistence(timeout: 10), "the dialog offers Unpair")
        XCTAssertTrue(cancel.exists, "the dialog offers Cancel")
        cancel.tap()
        XCTAssertTrue(app.element("settings-connection").waitForExistence(timeout: 10), "Settings stays")

        app.buttons["settings-unpair"].tap()
        XCTAssertTrue(unpair.waitForExistence(timeout: 10))
        unpair.tap()
        XCTAssertTrue(app.textFields["Pairing code"].waitForExistence(timeout: 10), "the pairing screen shows")
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 10)
        XCTAssertFalse(app.tabBars.firstMatch.exists, "no tab bar on the pairing screen")

        app.terminate()
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = nil
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 20)
        XCTAssertTrue(app.textFields["Pairing code"].waitForExistence(timeout: 10), "the pairing is gone")
    }
}
