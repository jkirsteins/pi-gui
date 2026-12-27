import XCTest

@MainActor
final class DesktopE2ETests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    func alphaRow(_ app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier ENDSWITH '-title' AND label == 'Alpha'")
        )
        .firstMatch
    }

    private func alphaId(_ app: XCUIApplication, timeout: TimeInterval) -> String? {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if let id = app.threadId(titled: "Alpha") { return id }
            Thread.sleep(forTimeInterval: 0.5)
        }
        return nil
    }

    private func send(_ app: XCUIApplication, _ text: String) {
        XCTAssertTrue(app.buttons["Send"].waitForExistence(timeout: 30), "Send shows")
        let field = app.element("composer-field")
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
        app.waitForStatus("Online", timeout: 30)

        alphaRow(app).tap()
        send(app, "from my phone")

        waitForLabel(banner, equals: "Desktop offline", timeout: 180)
        waitForLabel(banner, equals: "Online", timeout: 180)
        send(app, "after restart")
        Thread.sleep(forTimeInterval: 3)

        app.terminate()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launch()
        app.waitForStatus("Online", timeout: 60)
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

    func testGlassShell() throws {
        guard let payload = ProcessInfo.processInfo.environment["PI_E2E_PAYLOAD"], !payload.isEmpty else {
            XCTFail("PI_E2E_PAYLOAD is missing")
            return
        }
        let app = XCUIApplication()
        pairWithSeams(app, payload: payload)
        app.waitForStatus("Online", timeout: 180)
        XCTAssertTrue(app.navigationBars["Threads"].staticTexts["Online"].exists, "the subtitle says Online")
        XCTAssertFalse(app.otherElements["banner"].exists, "an online list shows no banner")

        let bar = app.tabBars.firstMatch
        let backlog = bar.buttons["Backlog"]
        let settings = bar.buttons["Settings"]
        XCTAssertTrue(backlog.waitForExistence(timeout: 30), "the Backlog tab shows")
        XCTAssertTrue(bar.buttons["Threads"].exists && settings.exists, "the Threads and Settings tabs show")
        // The tab bar drops the identifier of a tab that was hidden and shown again (iOS 26), so the
        // New thread tab is found by its label here.
        XCTAssertTrue(bar.buttons["New thread"].waitForExistence(timeout: 30), "the New thread button shows")

        backlog.tap()
        XCTAssertTrue(app.searchFields["Search tasks"].waitForExistence(timeout: 30), "the backlog search shows")
        XCTAssertTrue(backlog.isSelected, "Backlog is selected")

        app.tabBars.buttons["New thread"].tap()
        let newField = app.element("new-thread-field")
        XCTAssertTrue(newField.waitForExistence(timeout: 10), "the New thread sheet opens")
        let top = app.navigationBars.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        top.press(forDuration: 0.1, thenDragTo: top.withOffset(CGVector(dx: 0, dy: 700)))
        XCTAssertTrue(newField.waitForNonExistence(timeout: 10), "the sheet closes")
        XCTAssertTrue(backlog.isSelected, "Backlog is still selected")

        bar.buttons["Threads"].tap()
        XCTAssertTrue(alphaRow(app).waitForExistence(timeout: 10))
        alphaRow(app).tap()
        send(app, "from my phone")
        XCTAssertTrue(app.staticTexts["from my phone"].waitForExistence(timeout: 30), "the message shows")
        XCTAssertFalse(settings.exists && settings.isHittable, "the tab bar hides in a thread")
        let banner = app.otherElements["banner"]
        XCTAssertTrue(banner.waitForExistence(timeout: 10), "the thread screen shows the banner")
        waitForLabel(app.staticTexts["banner-title"], equals: "Online", timeout: 30)
        assertTranscriptUnderTheChrome(app, banner: banner)
        app.tapBack()
        XCTAssertTrue(settings.waitForExistence(timeout: 10))
        XCTAssertTrue(settings.isHittable, "the tab bar is back")

        settings.tap()
        waitForLabel(app.staticTexts["settings-connection"], equals: "Online", timeout: 10)
        let protocolText = app.staticTexts["settings-protocol"].label
        XCTAssertTrue(protocolText.contains(", session "), "protocol: \(protocolText)")
    }

    private func pairWithSeams(_ app: XCUIApplication, payload: String) {
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 30)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()
        XCTAssertTrue(alphaRow(app).waitForExistence(timeout: 180), "the thread Alpha shows after Allow")
    }

    // The transcript reaches under the banner and the composer, and with the keyboard open its first item
    // scrolled to the top sits below the banner. Leaves the keyboard closed.
    private func assertTranscriptUnderTheChrome(_ app: XCUIApplication, banner: XCUIElement) {
        let transcript = app.scrollViews["transcript"]
        let composer = app.element("composer-field")
        XCTAssertLessThan(transcript.frame.minY, banner.frame.minY, "the transcript reaches under the banner")
        XCTAssertGreaterThan(transcript.frame.maxY, composer.frame.minY, "the transcript reaches under the composer")

        composer.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 10), "the keyboard opens")
        let first = app.otherElements["message-0"]
        for _ in 0..<6 where !(first.exists && first.frame.minY >= banner.frame.maxY - 0.5 && first.isHittable) {
            transcript.swipeDown()
        }
        XCTAssertTrue(app.keyboards.firstMatch.exists, "the keyboard is open while measuring")
        XCTAssertTrue(first.exists, "the first item shows")
        XCTAssertGreaterThanOrEqual(first.frame.minY, banner.frame.maxY - 0.5, "the first item is below the banner")
        XCTAssertTrue(first.isHittable, "the first item can be tapped")

        if app.keyboards.firstMatch.exists {
            app.navigationBars.firstMatch.tap()
            if app.keyboards.firstMatch.exists { transcript.swipeDown() }
        }
    }

    func testNotificationTapOpensItsThread() throws {
        guard let payload = ProcessInfo.processInfo.environment["PI_E2E_PAYLOAD"], !payload.isEmpty else {
            XCTFail("PI_E2E_PAYLOAD is missing")
            return
        }
        let app = XCUIApplication()
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 30)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()
        XCTAssertTrue(alphaRow(app).waitForExistence(timeout: 180), "the thread Alpha shows after Allow")

        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = springboard.buttons["Allow"]
        XCTAssertTrue(allow.waitForExistence(timeout: 30), "the permission alert shows")
        allow.tap()

        XCUIDevice.shared.press(.home)
        tapBanner(springboard, timeout: 60)
        assertOpensAlpha(app, timeout: 30)

        app.terminate()
        tapBanner(springboard, timeout: 90)
        assertOpensAlpha(app, timeout: 90)
    }

    private func tapBanner(_ springboard: XCUIApplication, timeout: TimeInterval) {
        let banner = springboard.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS 'needs your attention'")
        )
        .firstMatch
        XCTAssertTrue(banner.waitForExistence(timeout: timeout), "a notification banner shows")
        banner.tap()
    }

    func assertOpensAlpha(_ app: XCUIApplication, timeout: TimeInterval) {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15), "the app comes to the front")
        XCTAssertTrue(app.navigationBars["Alpha"].waitForExistence(timeout: timeout), "the Alpha thread opens")
        Thread.sleep(forTimeInterval: 3)
        XCTAssertEqual(app.state, .runningForeground, "the app still runs")
    }

    func testAnswersCards() throws {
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

        let alpha = alphaId(app, timeout: 180)
        XCTAssertNotNil(alpha, "the thread Alpha shows after Allow")
        guard let alpha else { return }
        let mark = app.element("thread-\(alpha)-mark")
        waitForLabel(mark, equals: "Needs you", timeout: 180)
        app.element("thread-\(alpha)-title").tap()

        waitForLabel(app.staticTexts["card-heading"], equals: "Which database?", timeout: 120)
        XCTAssertEqual(app.buttons["card-option-0"].label, "Postgres")
        XCTAssertEqual(app.buttons["card-option-1"].label, "SQLite")
        XCTAssertEqual(app.buttons["card-close"].label, "Dismiss")
        XCTAssertTrue(app.staticTexts["We need one store."].waitForExistence(timeout: 30))
        app.buttons["card-option-1"].tap()
        answerText(app, "keep it small")
        let outcome = app.staticTexts.matching(NSPredicate(format: "identifier BEGINSWITH 'question-outcome-'"))
        let sqlite = outcome.matching(NSPredicate(format: "label == 'SQLite'")).firstMatch
        XCTAssertTrue(sqlite.waitForExistence(timeout: 60))

        waitForLabel(app.staticTexts["card-heading"], equals: "Which cache?", timeout: 120)
        app.buttons["card-option-0"].tap()
        app.buttons["Send"].tap()
        waitForLabel(app.staticTexts["composer-error"], equals: "Answered on the desktop: None", timeout: 120)
        XCTAssertTrue(outcome.matching(NSPredicate(format: "label == 'None'")).firstMatch.waitForExistence(timeout: 60))

        app.tapBack()
        XCTAssertTrue(app.element("thread-\(alpha)-title").waitForExistence(timeout: 10))
        XCTAssertTrue(
            app.element("thread-\(alpha)-mark").waitForNonExistence(timeout: 60), "Alpha no longer needs you")
    }

    func testShowsProviderLimit() throws {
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

        waitForLabel(banner, equals: "Claude limit reached", timeout: 180)
        let detail = app.staticTexts["banner-detail"]
        XCTAssertTrue(detail.waitForExistence(timeout: 10))
        let namesRestoreTime = detail.label.hasPrefix("Back at") || detail.label.hasPrefix("Back on")
        XCTAssertTrue(namesRestoreTime, "the detail names the restore time: \(detail.label)")

        alphaRow(app).tap()
        waitForLabel(banner, equals: "Claude limit reached", timeout: 30)
        send(app, "limit seen on phone")

        waitForLabel(banner, equals: "Online", timeout: 180)
    }

    private func answerText(_ app: XCUIApplication, _ text: String) {
        let field = app.element("composer-field")
        field.tap()
        field.typeText(text)
        app.buttons["Send"].tap()
    }
}
