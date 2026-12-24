import XCTest

@MainActor
final class DesktopE2ETests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    private func alphaRow(_ app: XCUIApplication) -> XCUIElement {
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

    private func assertOpensAlpha(_ app: XCUIApplication, timeout: TimeInterval) {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15), "the app comes to the front")
        XCTAssertTrue(app.navigationBars["Alpha"].waitForExistence(timeout: timeout), "the Alpha thread opens")
        Thread.sleep(forTimeInterval: 3)
        XCTAssertEqual(app.state, .runningForeground, "the app still runs")
    }

    private func pullDownNotificationCenter(_ springboard: XCUIApplication) {
        let top = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0))
        let bottom = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.8))
        top.press(forDuration: 0.1, thenDragTo: bottom)
    }

    private func notification(_ springboard: XCUIApplication, containing text: String) -> XCUIElement {
        let predicate = NSPredicate(format: "label CONTAINS %@", text)
        let banner = springboard.descendants(matching: .any).matching(identifier: "NotificationShortLookView")
            .matching(predicate).firstMatch
        if banner.waitForExistence(timeout: 60) { return banner }
        pullDownNotificationCenter(springboard)
        let listed = springboard.descendants(matching: .any).matching(identifier: "NotificationShortLookView")
            .matching(predicate).firstMatch
        _ = listed.waitForExistence(timeout: 90)
        return listed
    }

    private func choose(_ option: String, in springboard: XCUIApplication, of text: String) {
        let item = notification(springboard, containing: text)
        XCTAssertTrue(item.exists, "a notification with \(text) shows")
        item.swipeLeft()
        let view = springboard.buttons["View"]
        XCTAssertTrue(view.waitForExistence(timeout: 15), "View shows")
        view.tap()
        let action = springboard.buttons[option]
        XCTAssertTrue(action.waitForExistence(timeout: 15), "the action \(option) shows")
        action.tap()
    }

    func testNotificationActionAnswersItsCard() throws {
        guard let payload = ProcessInfo.processInfo.environment["PI_E2E_PAYLOAD"], !payload.isEmpty else {
            XCTFail("PI_E2E_PAYLOAD is missing")
            return
        }
        let options = ["Merge and archive", "Merge, keep open", "Not yet"]
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_QUICK_OPTIONS"] = String(
            data: try JSONEncoder().encode(options), encoding: .utf8)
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

        app.terminate()
        choose("Merge, keep open", in: springboard, of: "Merge it?")
        Thread.sleep(forTimeInterval: 15)
        XCTAssertNotEqual(app.state, .runningForeground, "the answer does not open the app")

        XCUIDevice.shared.press(.home)
        choose("Not yet", in: springboard, of: "Merge it?")
        let followUp = springboard.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS %@", "Could not answer \"Not yet\"")
        )
        .firstMatch
        if !followUp.waitForExistence(timeout: 60) { pullDownNotificationCenter(springboard) }
        XCTAssertTrue(followUp.waitForExistence(timeout: 90), "the follow-up notification shows")
        followUp.tap()
        assertOpensAlpha(app, timeout: 90)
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
