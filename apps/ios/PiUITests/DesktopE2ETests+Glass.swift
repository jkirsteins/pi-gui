import XCTest

extension DesktopE2ETests {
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
        assertEmptyMergeQueueRow(app)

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
        assertChoicesOfAPlainFolder(app)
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
        assertNoDecisions(app)
        app.tapBack()
        XCTAssertTrue(settings.waitForExistence(timeout: 10))
        XCTAssertTrue(settings.isHittable, "the tab bar is back")

        settings.tap()
        waitForLabel(app.staticTexts["settings-connection"], equals: "Online", timeout: 10)
        let protocolText = app.staticTexts["settings-protocol"].label
        XCTAssertTrue(protocolText.contains(", session "), "protocol: \(protocolText)")
    }

    // The project is not a git repository: both choices show, disabled, each with its reason.
    private func assertChoicesOfAPlainFolder(_ app: XCUIApplication) {
        let place = app.element("new-thread-environment")
        let process = app.element("new-thread-process")
        XCTAssertTrue(place.waitForExistence(timeout: 10), "Local / Worktree shows")
        XCTAssertTrue(process.exists, "Lifecycle / Freeform shows")
        XCTAssertFalse(place.isEnabled, "Local / Worktree is disabled")
        XCTAssertFalse(process.isEnabled, "Lifecycle / Freeform is disabled")
        XCTAssertTrue(place.buttons["Local"].isSelected, "Local is selected")
        XCTAssertTrue(process.buttons["Freeform"].isSelected, "Freeform is selected")
        XCTAssertEqual(
            app.element("new-thread-environment-note").label, "This project is not a git repository.")
        XCTAssertEqual(
            app.element("new-thread-process-note").label, "Lifecycle runs only in a Worktree thread.")
    }

    // With no lane the Merge queue row still shows, closed, above the projects, and opens to nothing.
    private func assertEmptyMergeQueueRow(_ app: XCUIApplication) {
        let toggle = app.element("merge-queue-toggle")
        waitForLabel(toggle, equals: "Merge queue, Empty", timeout: 30)
        XCTAssertEqual(toggle.value as? String, "collapsed")
        // The row's button takes the identifiers of its parts too, so each part is found by its type.
        XCTAssertEqual(app.staticTexts["merge-queue-empty"].label, "Empty")
        let chips = app.otherElements.matching(NSPredicate(format: "identifier BEGINSWITH 'merge-queue-chip-'"))
        XCTAssertEqual(chips.count, 0)
        XCTAssertLessThan(toggle.frame.maxY, alphaRow(app).frame.minY, "the row is above the projects")
        let lanes = app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier BEGINSWITH 'merge-lane-'"))
        toggle.tap()
        XCTAssertEqual(toggle.value as? String, "expanded")
        XCTAssertEqual(lanes.count, 0)
        toggle.tap()
        XCTAssertEqual(toggle.value as? String, "collapsed")
        XCTAssertEqual(toggle.label, "Merge queue, Empty")
    }

    // A plain thread has no decisions: no button in the top bar and no Decisions tab in the side panel.
    private func assertNoDecisions(_ app: XCUIApplication) {
        XCTAssertFalse(app.element("thread-decisions").exists)
        app.buttons["side-panel-button"].tap()
        XCTAssertTrue(app.element("side-panel-tab-intent").waitForExistence(timeout: 10))
        XCTAssertFalse(app.element("side-panel-tab-decisions").exists)
        app.buttons["side-panel-done"].tap()
        XCTAssertTrue(app.buttons["side-panel-done"].waitForNonExistence(timeout: 10))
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
}
