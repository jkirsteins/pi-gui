import XCTest

extension DemoTests {
    // The thread list scrolls; the demo's task threads sit below the first screen.
    private func openLowThread(_ app: XCUIApplication, id: String) {
        let title = app.element("thread-\(id)-title")
        var swipes = 0
        while !title.isHittable, swipes < 3 {
            app.swipeUp()
            swipes += 1
        }
        openThread(app, id: id)
    }

    private func openIntent(_ app: XCUIApplication) -> XCUIElement {
        let button = app.buttons["intent-button"]
        XCTAssertTrue(button.waitForExistence(timeout: 10), "the Intent button shows")
        button.tap()
        let sheet = app.element("intent-sheet")
        XCTAssertTrue(sheet.waitForExistence(timeout: 10), "the intent sheet opens")
        return sheet
    }

    private func diagram(_ app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier BEGINSWITH %@", "diagram-mermaid:")
        ).element(boundBy: 0)
    }

    private func closeIntent(_ app: XCUIApplication) {
        app.buttons["Done"].tap()
        XCTAssertTrue(app.element("intent-sheet").waitForNonExistence(timeout: 10), "the sheet closes")
    }

    private func checkUnderstanding(_ app: XCUIApplication) -> String {
        _ = openIntent(app)
        XCTAssertTrue(textContaining(app, "pricing page").waitForExistence(timeout: 10))
        XCTAssertFalse(app.element("intent-note").exists)
        let chart = diagram(app)
        XCTAssertTrue(chart.waitForExistence(timeout: 10), "the diagram shows")
        waitForValue(chart, "loaded", timeout: 30)
        return chart.identifier
    }

    func testIntentSheetShowsTheUnderstandingInLeadAndWorker() {
        let app = launchDemo()
        // The pricing page task is a subtask of the epic workflow, so its pills sit in the workflow thread.
        openLowThread(app, id: "demo-8")
        let lead = app.element("pill-demo-5")
        XCTAssertTrue(lead.waitForExistence(timeout: 10))
        lead.tap()
        XCTAssertTrue(app.buttons["Chat with Workflow"].waitForExistence(timeout: 10))
        let leadDiagram = checkUnderstanding(app)
        closeIntent(app)
        XCTAssertTrue(app.element("read-only-notice").waitForExistence(timeout: 10), "the thread screen shows again")

        let designer = app.element("pill-demo-6")
        XCTAssertTrue(designer.waitForExistence(timeout: 10))
        designer.tap()
        XCTAssertTrue(designer.waitForSelected(timeout: 10))
        let workerDiagram = checkUnderstanding(app)
        XCTAssertEqual(workerDiagram, leadDiagram)
    }

    func testIntentSheetMarksAnUnconfirmedTaskAndShowsAPlainThread() {
        let app = launchDemo()
        openLowThread(app, id: "demo-9")
        let sheet = openIntent(app)
        let note = app.element("intent-note")
        XCTAssertTrue(note.waitForExistence(timeout: 10))
        XCTAssertEqual(note.label, "Not confirmed yet.")
        let first = sheet.staticTexts["Run the tests for the settings screen."]
        XCTAssertTrue(first.waitForExistence(timeout: 10))
        XCTAssertLessThanOrEqual(note.frame.maxY, first.frame.minY)
        closeIntent(app)
        app.tapBack()

        openThread(app, id: "demo-1")
        _ = openIntent(app)
        XCTAssertTrue(app.staticTexts["Run the tests for the settings screen."].waitForExistence(timeout: 10))
        XCTAssertFalse(app.element("intent-note").exists)
    }

    func testIntentSheetFollowsALiveChange() {
        let app = launchDemo()
        openLowThread(app, id: "demo-9")
        let field = app.element("composer-field")
        field.tap()
        field.typeText("Confirm it")
        app.buttons["send"].tap()
        _ = openIntent(app)
        let note = app.element("intent-note")
        XCTAssertTrue(note.waitForExistence(timeout: 5))
        XCTAssertEqual(note.label, "Not confirmed yet.")
        XCTAssertTrue(note.waitForNonExistence(timeout: 20), "the note goes once the task is confirmed")
        XCTAssertTrue(app.staticTexts["Release notes"].waitForExistence(timeout: 10))
        XCTAssertTrue(textContaining(app, "2.0 release notes").waitForExistence(timeout: 10))
        XCTAssertTrue(app.element("intent-sheet").exists, "the sheet stayed open")
    }
}
