import XCTest

@MainActor
extension DemoTests {
    func value(_ element: XCUIElement) -> String {
        element.exists ? (element.value as? String ?? "") : "(missing)"
    }

    func waitForValue(_ element: XCUIElement, _ expected: String, timeout: TimeInterval) {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if value(element) == expected { return }
            Thread.sleep(forTimeInterval: 0.25)
        }
        XCTFail("Expected value \"\(expected)\", last was \"\(value(element))\" for \(element)")
    }

    func scrollUp(_ app: XCUIApplication, to element: XCUIElement) {
        let transcript = app.scrollViews["transcript"]
        var swipes = 0
        while !element.waitForExistence(timeout: 1), swipes < 25 {
            transcript.swipeDown()
            swipes += 1
        }
        XCTAssertTrue(element.exists, "\(element) shows after \(swipes) swipes")
    }

    func testTranscriptDrawsLikeTheDesktop() {
        let app = launchDemo()
        openThread(app, id: "demo-4")

        let diagrams = app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier BEGINSWITH %@", "diagram-mermaid:"))
        let broken = diagrams.element(boundBy: 1)
        scrollUp(app, to: broken)
        waitForValue(broken, "failed", timeout: 30)
        let error = textContaining(app, "Diagram could not be rendered: ")
        XCTAssertTrue(error.waitForExistence(timeout: 5), "the diagram error shows")
        XCTAssertTrue(error.label.hasPrefix("Diagram could not be rendered: "))
        let first = diagrams.element(boundBy: 0)
        scrollUp(app, to: first)
        waitForValue(first, "loaded", timeout: 30)
        app.tapBack()
        openThread(app, id: "demo-4")
        let again = app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier BEGINSWITH %@", "diagram-mermaid:")
        ).element(boundBy: 0)
        scrollUp(app, to: again)
        waitForValue(again, "loaded", timeout: 10)

        let remote = textContaining(app, "https://example.com/badge.png")
        scrollUp(app, to: remote)
        XCTAssertTrue(remote.label.contains("Build status"), "the remote image shows its alt text")

        let missing = app.element("image-file:/demo/missing.png")
        scrollUp(app, to: missing)
        waitForValue(missing, "failed", timeout: 20)
        XCTAssertEqual(missing.label, "The old lockfile /demo/missing.png")

        let log = app.element("image-file:/demo/install-log.png")
        scrollUp(app, to: log)
        waitForValue(log, "loaded", timeout: 20)

        let worked = app.element("worked-3")
        scrollUp(app, to: worked)
        XCTAssertEqual(worked.label, "Worked for 2m 5s")

        let attachment = app.element("image-att:demo-4:0:0")
        scrollUp(app, to: attachment)
        waitForValue(attachment, "loaded", timeout: 20)

        let tools = app.element("tools-1")
        scrollUp(app, to: tools)
        tools.tap()
        let meta = app.staticTexts["tool-meta-2"]
        XCTAssertTrue(meta.waitForExistence(timeout: 5), "the folded tool rows show")
        XCTAssertTrue(meta.label.hasSuffix("failed"), "the failed tool row ends with failed: \(meta.label)")

        checkSlowChart(app)
    }

    func checkSlowChart(_ app: XCUIApplication) {
        app.tapBack()
        openThread(app, id: "demo-3")
        let chart = app.element("image-file:/demo/slow-chart.png")
        var swipes = 0
        while !chart.waitForExistence(timeout: 1), swipes < 25 {
            app.scrollViews["transcript"].swipeDown()
            swipes += 1
        }
        XCTAssertTrue(chart.waitForExistence(timeout: 5), "the chart shows")
        XCTAssertEqual(value(chart), "loading", "the slow chart shows the placeholder first")
        waitForValue(chart, "loaded", timeout: 20)
    }

    func testFailedStepOpensTheFullError() {
        let app = launchDemo()
        openThread(app, id: "demo-4")
        let tools = app.element("tools-1")
        scrollUp(app, to: tools)
        tools.tap()

        let failed = app.element("tool-row-2")
        XCTAssertTrue(failed.waitForExistence(timeout: 5), "the failed row shows")
        failed.tap()
        let sheet = app.element("failed-step-detail")
        XCTAssertTrue(sheet.waitForExistence(timeout: 5), "the sheet opens")
        XCTAssertTrue(sheet.staticTexts["Ran pnpm install"].exists, "the sheet names the step")
        let detail = sheet.staticTexts.matching(
            NSPredicate(format: "label CONTAINS %@", "no space left on device")
        ).firstMatch
        XCTAssertTrue(detail.exists, "the sheet shows the full error")
        sheet.buttons["Done"].tap()
        XCTAssertTrue(waitForGone(sheet, timeout: 5), "the sheet closes")

        app.element("tool-row-1").tap()
        XCTAssertFalse(
            app.element("failed-step-detail").waitForExistence(timeout: 2),
            "a row with no error opens nothing")
    }

    func waitForGone(_ element: XCUIElement, timeout: TimeInterval) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if !element.exists { return true }
            Thread.sleep(forTimeInterval: 0.25)
        }
        return !element.exists
    }

    func testCardOptionsTickLikeCheckboxes() {
        let app = launchDemo()
        openThread(app, id: "demo-2")
        let option = app.buttons["card-option-0"]
        XCTAssertTrue(option.waitForExistence(timeout: 10))
        XCTAssertEqual(option.label, "Confirm")
        XCTAssertEqual(value(option), "unchecked")
        XCTAssertGreaterThanOrEqual(option.frame.height, 43.5, "the row is tall enough to tap")
        option.tap()
        waitForValue(option, "checked", timeout: 5)
        XCTAssertTrue(option.isSelected, "a ticked option is selected")
        option.tap()
        waitForValue(option, "unchecked", timeout: 5)
        XCTAssertFalse(option.isSelected, "an unticked option is not selected")
    }
}
