import XCTest

extension DesktopE2ETests {
    /// How far the lowest text of the transcript ends above the composer; negative when it ends under it.
    private func endGap(_ app: XCUIApplication) -> CGFloat? {
        guard let snapshot = try? app.scrollViews["transcript"].snapshot() else { return nil }
        var lowest: CGFloat?
        func walk(_ node: XCUIElementSnapshot) {
            if node.elementType == .staticText, !node.frame.isEmpty {
                lowest = max(lowest ?? node.frame.maxY, node.frame.maxY)
            }
            node.children.forEach(walk)
        }
        walk(snapshot)
        let composer = app.element("composer").frame
        return lowest.map { composer.minY - $0 }
    }

    /// Waits until the transcript ends just above the composer: not under it and with no empty space between.
    private func assertEndsAboveComposer(
        _ app: XCUIApplication, _ message: String, file: StaticString = #filePath, line: UInt = #line
    ) {
        var last: CGFloat?
        let deadline = Date().addingTimeInterval(8)
        while Date() < deadline {
            last = endGap(app)
            if let last, (0...40).contains(last) { return }
            Thread.sleep(forTimeInterval: 0.5)
        }
        let gap = last.map { "\($0)" } ?? "unknown"
        XCTFail("\(message): the transcript ends \(gap) points above the composer", file: file, line: line)
    }

    func testTranscriptEndStaysAboveComposer() throws {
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
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.waitForExistence(timeout: 5) { allow.tap() }
        alphaRow(app).tap()
        let lastLine = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Para 16.'")).firstMatch
        let jump = app.buttons["jump-to-latest"]

        send(app, "fill")
        XCTAssertTrue(app.staticTexts["Line 120"].waitForExistence(timeout: 120), "the first reply shows")
        send(app, "short")
        XCTAssertTrue(app.staticTexts["Scripted reply"].waitForExistence(timeout: 60), "the second reply shows")
        send(app, "long")
        XCTAssertTrue(lastLine.waitForExistence(timeout: 60), "the long reply shows")
        assertEndsAboveComposer(app, "after the replies, with the keyboard open")

        for round in 1...4 {
            app.tapBack()
            alphaRow(app).tap()
            XCTAssertTrue(lastLine.waitForExistence(timeout: 30), "the long reply shows again")
            Thread.sleep(forTimeInterval: 2)
            assertEndsAboveComposer(app, "after opening the thread again, round \(round)")
            XCTAssertFalse(jump.exists, "no button at the bottom, round \(round)")
        }

        let transcript = app.scrollViews["transcript"]
        let start = transcript.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.4))
        start.press(
            forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: 100)), withVelocity: .slow,
            thenHoldForDuration: 0.2)
        XCTAssertTrue(jump.waitForExistence(timeout: 10), "the button shows when the end is under the composer")
        jump.tap()
        XCTAssertTrue(jump.waitForNonExistence(timeout: 10), "the button goes away after the jump")
        assertEndsAboveComposer(app, "after the jump")

        send(app, "card")
        assertCardEndsAboveComposer(app)
    }

    private func assertCardEndsAboveComposer(_ app: XCUIApplication) {
        let options = app.element("card-options")
        XCTAssertTrue(options.waitForExistence(timeout: 60), "the card shows")
        let composer = app.element("composer")
        var gap: CGFloat = -.infinity
        let deadline = Date().addingTimeInterval(8)
        while Date() < deadline {
            gap = composer.frame.minY - options.frame.maxY
            if (0...60).contains(gap) { break }
            Thread.sleep(forTimeInterval: 0.5)
        }
        XCTAssertTrue((0...60).contains(gap), "the card ends \(gap) points above the composer, with the keyboard open")
    }
}
