import XCTest

extension XCTestCase {
    @MainActor
    func waitForLabel(
        _ element: XCUIElement, equals expected: String, timeout: TimeInterval, file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if element.exists, element.label == expected { return }
            Thread.sleep(forTimeInterval: 0.25)
        }
        let last = element.exists ? element.label : "(missing)"
        XCTFail("Expected label \"\(expected)\", last was \"\(last)\"", file: file, line: line)
    }
}

extension XCTestCase {
    /// Launches `app` paired with the test pairing of `sealed-notice.json`, whose relay never answers,
    /// and waits until the threads screen shows "Connecting" or "Reconnecting".
    @MainActor
    func launchUnreachable(_ app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) throws {
        let url = try XCTUnwrap(
            Bundle(for: LayoutTests.self).url(forResource: "sealed-notice", withExtension: "json"))
        let fixture = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = try XCTUnwrap(fixture["pairing"] as? String)
        forgetPairingAfterTest()
        app.launch()
        let banner = app.staticTexts["banner-title"]
        let deadline = Date().addingTimeInterval(20)
        while Date() < deadline {
            if banner.exists, banner.label.hasPrefix("Connecting") || banner.label.hasPrefix("Reconnecting") { return }
            Thread.sleep(forTimeInterval: 0.25)
        }
        let last = banner.exists ? banner.label : "(missing)"
        XCTFail("Expected Connecting or Reconnecting, last was \"\(last)\"", file: file, line: line)
    }
}

extension XCTestCase {
    /// Makes the test's teardown forget the pairing that a launch seeded, so later tests start unpaired.
    @MainActor
    func forgetPairingAfterTest() {
        addTeardownBlock { @MainActor in
            let clean = XCUIApplication()
            clean.terminate()
            clean.launchEnvironment["PI_TEST_SEAMS"] = "1"
            clean.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = ""
            clean.launchEnvironment["PI_TEST_WAITING_MESSAGES"] = ""
            clean.launch()
            _ = clean.textFields["Pairing code"].waitForExistence(timeout: 20)
            clean.terminate()
        }
    }
}

extension XCUIElement {
    func waitForSelected(timeout: TimeInterval) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if exists, isSelected { return true }
            Thread.sleep(forTimeInterval: 0.25)
        }
        return false
    }
}

extension XCUIApplication {
    /// Waits until the status shows in the banner or, on the thread list, in the large title's subtitle.
    @MainActor
    func waitForStatus(
        _ expected: String, timeout: TimeInterval, file: StaticString = #filePath, line: UInt = #line
    ) {
        let banner = staticTexts["banner-title"]
        let subtitle = navigationBars["Threads"].staticTexts[expected]
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if banner.exists, banner.label == expected { return }
            if subtitle.exists { return }
            Thread.sleep(forTimeInterval: 0.25)
        }
        let last = banner.exists ? banner.label : "(missing)"
        XCTFail("Expected the status \"\(expected)\", the last banner was \"\(last)\"", file: file, line: line)
    }
}

extension XCUIApplication {
    func element(_ identifier: String) -> XCUIElement {
        descendants(matching: .any).matching(NSPredicate(format: "identifier == %@", identifier)).firstMatch
    }
}

extension XCUIApplication {
    func tapBack() {
        let back = navigationBars.buttons["BackButton"]
        XCTAssertTrue(back.waitForExistence(timeout: 10), "the Back button shows")
        back.tap()
        XCTAssertTrue(element("composer-field").waitForNonExistence(timeout: 10), "back to the thread list")
    }

    // The row's thread id, found by its title part, for threads whose id the test does not know.
    func threadId(titled title: String) -> String? {
        let part = descendants(matching: .any).matching(
            NSPredicate(format: "identifier ENDSWITH '-title' AND label == %@", title)
        )
        .firstMatch
        guard part.exists else { return nil }
        return String(part.identifier.dropFirst("thread-".count).dropLast("-title".count))
    }
}

extension XCTestCase {
    /// Wraps saved waiting messages in the value of the pairing that owns them.
    func savedWaiting(of pairing: String) throws -> (String) -> String {
        let data = try XCTUnwrap(Data(base64Encoded: pairing))
        let credentials = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        let owner = try XCTUnwrap(credentials["phone_id"] as? String)
        return { messages in #"{"owner":"\#(owner)","messages":[\#(messages)]}"# }
    }
}
