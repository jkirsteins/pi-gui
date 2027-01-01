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

    func send(_ app: XCUIApplication, _ text: String) {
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
        sendTwoAndCancelTheFirst(app)
        waitForLabel(banner, equals: "Online", timeout: 180)
        XCTAssertTrue(app.staticTexts["Sends when connected"].waitForNonExistence(timeout: 30))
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
        app.tabBars.buttons["Settings"].tap()
        XCTAssertTrue(app.element("settings-connection").waitForExistence(timeout: 10))

        XCUIDevice.shared.press(.home)
        tapBanner(springboard, timeout: 60)
        assertOpensAlpha(app, timeout: 30)

        app.terminate()
        tapBanner(springboard, timeout: 90)
        assertOpensAlpha(app, timeout: 90)
    }

    func tapBanner(_ springboard: XCUIApplication, timeout: TimeInterval) {
        let banner = springboard.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS 'needs your attention'")
        )
        .firstMatch
        XCTAssertTrue(banner.waitForExistence(timeout: timeout), "a notification banner shows")
        banner.tap()
    }

    func assertOpensAlpha(_ app: XCUIApplication, timeout: TimeInterval) {
        // A cold launch waits on the simulator's process spawn, which took 25 s on a loaded host, so the
        // foreground wait gets the same allowance as the thread screen.
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: timeout), "the app comes to the front")
        XCTAssertTrue(app.navigationBars["Alpha"].waitForExistence(timeout: timeout), "the Alpha thread opens")
        XCTAssertTrue(app.navigationBars["Alpha"].isHittable, "the Alpha thread is in front")
        // The tab bar hides on a pushed thread; when its Threads button is still reported, it is selected.
        let threads = app.tabBars.buttons["Threads"]
        if threads.exists { XCTAssertTrue(threads.isSelected, "the Threads tab is selected") }
        Thread.sleep(forTimeInterval: 3)
        XCTAssertEqual(app.state, .runningForeground, "the app still runs")
    }

    func testShowsCardContext() throws {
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
        app.element("thread-\(alpha)-title").tap()

        waitForLabel(app.staticTexts["card-heading"], equals: "Which database?", timeout: 120)
        let button = app.buttons["card-context"]
        XCTAssertTrue(button.waitForExistence(timeout: 30) && button.label == "Show context")
        let heading = app.staticTexts.matching(
            NSPredicate(format: "identifier BEGINSWITH 'question-heading-' AND label == 'Which database?'")
        ).firstMatch
        let lastLine = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Line 80'")).firstMatch
        if !lastLine.waitForExistence(timeout: 10) {
            app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'section-'")).firstMatch.tap()
        }
        XCTAssertTrue(lastLine.waitForExistence(timeout: 30), "the record's context is loaded")
        XCTAssertFalse(heading.exists && heading.isHittable, "the record's heading is off screen")
        button.tap()
        let shown = expectation(for: NSPredicate(format: "exists == true AND hittable == true"), evaluatedWith: heading)
        wait(for: [shown], timeout: 10)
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

    func testAnswersWorkerCard() throws {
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

        let deadline = Date().addingTimeInterval(180)
        var lead: String?
        while lead == nil, Date() < deadline {
            lead = app.threadId(titled: "Lead")
            if lead == nil { Thread.sleep(forTimeInterval: 0.5) }
        }
        XCTAssertNotNil(lead, "the thread Lead shows after Allow")
        guard let lead else { return }
        app.element("thread-\(lead)-title").tap()

        waitForLabel(app.staticTexts["card-heading"], equals: "Which store?", timeout: 120)
        XCTAssertEqual(app.staticTexts["card-from"].label, "Reviewer")
        XCTAssertEqual(app.buttons["card-option-0"].label, "Disk")
        XCTAssertEqual(app.buttons["card-option-1"].label, "Memory")
        let from = app.staticTexts.matching(NSPredicate(format: "identifier BEGINSWITH 'question-from-'"))
        XCTAssertTrue(from.firstMatch.waitForExistence(timeout: 30))
        XCTAssertEqual(from.firstMatch.label, "Reviewer")

        app.buttons["card-option-0"].tap()
        app.buttons["Send"].tap()
        let outcome = app.staticTexts.matching(NSPredicate(format: "identifier BEGINSWITH 'question-outcome-'"))
        XCTAssertTrue(
            outcome.matching(NSPredicate(format: "label == 'Disk'")).firstMatch.waitForExistence(timeout: 60))
        XCTAssertTrue(app.staticTexts["card-heading"].waitForNonExistence(timeout: 60), "the card closes")
        XCTAssertEqual(from.firstMatch.label, "Reviewer")
        checkDecisionsTab(app)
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

        waitForLabel(banner, equals: "Anthropic plan limit reached", timeout: 180)
        let detail = app.staticTexts["banner-detail"]
        XCTAssertTrue(detail.waitForExistence(timeout: 10))
        let namesRestoreTime = detail.label.hasPrefix("Back at") || detail.label.hasPrefix("Back on")
        XCTAssertTrue(namesRestoreTime, "the detail names the restore time: \(detail.label)")

        assertListHeaderDoesNotOverlap(app, status: banner, detail: detail)

        alphaRow(app).tap()
        waitForLabel(banner, equals: "Anthropic plan limit reached", timeout: 30)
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

extension DesktopE2ETests {
    fileprivate func assertListHeaderDoesNotOverlap(_ app: XCUIApplication, status: XCUIElement, detail: XCUIElement) {
        // The system wraps the status in a second element labelled "Threads", so the title is the first match.
        let stacked = [
            app.navigationBars["Threads"].staticTexts["Threads"].firstMatch, status, detail, alphaRow(app),
        ]
        for (above, below) in zip(stacked, stacked.dropFirst()) {
            XCTAssertLessThanOrEqual(above.frame.maxY, below.frame.minY + 3, "\(above.label) is above \(below.label)")
        }
    }

    fileprivate func dragDuringStream(_ app: XCUIApplication) {
        let transcript = app.scrollViews["transcript"]
        let jump = app.buttons["jump-to-latest"]
        send(app, "stream")
        XCTAssertTrue(
            lineIsHittable(app, "Streamed ", prefix: true, timeout: 60), "a streamed line shows at the bottom")
        let streamStart = Date()
        for _ in 0..<3 {
            transcript.swipeDown()
        }
        waitForLabel(jump, equals: "New activity below", timeout: 20)
        Thread.sleep(forTimeInterval: 3)
        XCTAssertTrue(jump.exists, "a drag during the stream stays where it is")
        XCTAssertEqual(jump.label, "New activity below")

        let rest = 20 - Date().timeIntervalSince(streamStart)
        if rest > 0 { Thread.sleep(forTimeInterval: rest) }
        jump.tap()
        XCTAssertTrue(lineIsHittable(app, "Streamed 60", timeout: 30), "the last streamed line shows after the jump")
        XCTAssertTrue(jump.waitForNonExistence(timeout: 10), "the button goes away after the second jump")

    }

    func testScrollAnchoring() throws {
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
        alphaRow(app).tap()
        let transcript = app.scrollViews["transcript"]
        let jump = app.buttons["jump-to-latest"]
        func hittable(_ text: String, timeout: TimeInterval) -> Bool {
            lineIsHittable(app, text, timeout: timeout)
        }

        send(app, "fill")
        XCTAssertTrue(hittable("Line 120", timeout: 120), "the last line shows at the bottom")
        XCTAssertFalse(jump.exists, "no button at the bottom")

        transcript.swipeDown()
        transcript.swipeDown()
        XCTAssertTrue(jump.waitForExistence(timeout: 10), "the button shows after scrolling up")
        XCTAssertEqual(jump.label, "Jump to latest")
        jump.tap()
        XCTAssertTrue(jump.waitForNonExistence(timeout: 10), "the button goes away after the jump")
        XCTAssertTrue(hittable("Line 120", timeout: 10), "the last line shows after the jump")

        dragDuringStream(app)

        transcript.swipeDown()
        transcript.swipeDown()
        XCTAssertTrue(jump.waitForExistence(timeout: 10), "the button shows again")
        send(app, "after scroll")
        XCTAssertTrue(hittable("after scroll", timeout: 30), "an own send lands at the bottom")
        XCTAssertTrue(jump.waitForNonExistence(timeout: 10), "no button after the send")
    }

    fileprivate func lineIsHittable(
        _ app: XCUIApplication, _ text: String, prefix: Bool = false, timeout: TimeInterval
    ) -> Bool {
        let format = prefix ? "label BEGINSWITH %@" : "label == %@"
        let matches = NSPredicate(format: format, text)
        let transcript = app.scrollViews["transcript"]
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            // One snapshot of the transcript: the lazy stack recycles rows, so resolving each row on its own
            // can fail when a row goes away between the query and the frame read.
            if let snapshot = try? transcript.snapshot(), shows(snapshot, matches, in: snapshot.frame) {
                return true
            }
            Thread.sleep(forTimeInterval: 0.5)
        }
        return false
    }

    fileprivate func shows(_ node: XCUIElementSnapshot, _ matches: NSPredicate, in frame: CGRect) -> Bool {
        if node.elementType == .staticText, matches.evaluate(with: ["label": node.label]),
            frame.contains(CGPoint(x: node.frame.midX, y: node.frame.midY))
        {
            return true
        }
        return node.children.contains { shows($0, matches, in: frame) }
    }
}
