import XCTest

extension DesktopE2ETests {
    func threadRow(_ app: XCUIApplication, _ title: String) -> XCUIElement {
        app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier ENDSWITH '-title' AND label == %@", title)
        )
        .firstMatch
    }

    // The marker's text lies inside the transcript's visible frame, without any swipe.
    func assertInView(
        _ app: XCUIApplication, _ marker: String, timeout: TimeInterval = 10, file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let text = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", marker)).firstMatch
        let pane = app.scrollViews["transcript"]
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if text.exists, pane.exists, pane.frame.intersects(text.frame) { return }
            Thread.sleep(forTimeInterval: 0.25)
        }
        let seen = text.exists ? "\(text.frame)" : "(missing)"
        XCTFail("\(marker) is not in the transcript's frame \(pane.frame): \(seen)", file: file, line: line)
    }

    func composerText(_ app: XCUIApplication) -> String {
        app.element("composer-field").value as? String ?? ""
    }

    func waitForComposer(
        _ app: XCUIApplication, equals expected: String, timeout: TimeInterval, file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if composerText(app) == expected { return }
            Thread.sleep(forTimeInterval: 0.25)
        }
        XCTFail(
            "Expected the composer to show \"\(expected)\", it showed \"\(composerText(app))\"", file: file, line: line)
    }

    func pairWithSeams(_ app: XCUIApplication) {
        guard let payload = ProcessInfo.processInfo.environment["PI_E2E_PAYLOAD"], !payload.isEmpty else {
            XCTFail("PI_E2E_PAYLOAD is missing")
            return
        }
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 30)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()
        XCTAssertTrue(alphaRow(app).waitForExistence(timeout: 180), "the thread Alpha shows after Allow")
        waitForLabel(app.staticTexts["banner-title"], equals: "Online", timeout: 60)
    }

    func testOpensFromCacheAndKeepsTheLastMessage() throws {
        let app = XCUIApplication()
        pairWithSeams(app)
        let banner = app.staticTexts["banner-title"]

        alphaRow(app).tap()
        assertInView(app, "ALPHA-END")
        let field = app.element("composer-field")
        field.tap()
        field.typeText("phone draft")
        app.tapBack()

        XCTAssertTrue(threadRow(app, "Bravo").waitForExistence(timeout: 30), "the thread Bravo shows")
        threadRow(app, "Bravo").tap()
        assertInView(app, "BRAVO-END")
        send(app, "ready")
        app.tapBack()

        // The desktop now delays every subscribe by 5 seconds and renames Bravo to "Go".
        XCTAssertTrue(threadRow(app, "Go").waitForExistence(timeout: 120), "the rename shows")
        alphaRow(app).tap()
        assertInView(app, "ALPHA-END", timeout: 3)
        XCTAssertTrue(app.element("transcript-refreshing").exists, "the cached rows show as refreshing")
        waitForComposer(app, equals: "phone draft", timeout: 3)
        // A tap right of the text puts the caret at its end.
        app.element("composer-field").coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        app.element("composer-field").typeText(" more")
        XCTAssertEqual(composerText(app), "phone draft more")
        app.buttons["Send"].tap()

        XCTAssertTrue(app.navigationBars["Alpha resynced"].waitForExistence(timeout: 180), "the rename shows")
        assertInView(app, "ALPHA-REPLY-9", timeout: 60)
        XCTAssertTrue(
            app.element("transcript-refreshing").waitForNonExistence(timeout: 30), "the mark is gone after the resync")

        // The desktop quits and starts again, then renames Alpha: the title proves the phone resynced.
        XCTAssertTrue(app.navigationBars["Alpha back"].waitForExistence(timeout: 300), "the desktop came back")
        waitForLabel(banner, equals: "Online", timeout: 60)
        assertInView(app, "ALPHA-REPLY-9", timeout: 60)

        XCUIDevice.shared.press(.home)
        Thread.sleep(forTimeInterval: 5)
        app.activate()
        assertInView(app, "ALPHA-REPLY-9", timeout: 30)
    }
}
