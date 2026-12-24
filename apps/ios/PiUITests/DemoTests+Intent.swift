import XCTest

extension DemoTests {
    // The thread list scrolls; the demo's task threads sit below the first screen.
    func openLowThread(_ app: XCUIApplication, id: String) {
        let title = app.element("thread-\(id)-title")
        var swipes = 0
        while !title.isHittable, swipes < 3 {
            app.swipeUp()
            swipes += 1
        }
        openThread(app, id: id)
    }

    func openSidePanel(_ app: XCUIApplication) -> XCUIElement {
        let button = app.buttons["side-panel-button"]
        XCTAssertTrue(button.waitForExistence(timeout: 10), "the side panel button shows")
        button.tap()
        let sheet = app.element("side-panel-sheet")
        XCTAssertTrue(sheet.waitForExistence(timeout: 10), "the side panel opens")
        return sheet
    }

    func closeSidePanel(_ app: XCUIApplication) {
        app.buttons["Done"].tap()
        XCTAssertTrue(app.element("side-panel-sheet").waitForNonExistence(timeout: 10), "the sheet closes")
    }

    private func diagram(_ app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier BEGINSWITH %@", "diagram-mermaid:")
        ).element(boundBy: 0)
    }

    private func checkUnderstanding(_ app: XCUIApplication) -> String {
        _ = openSidePanel(app)
        XCTAssertTrue(app.buttons["side-panel-tab-intent"].isSelected)
        XCTAssertFalse(app.buttons["side-panel-tab-workflow"].exists)
        XCTAssertTrue(textContaining(app, "pricing page").waitForExistence(timeout: 10))
        XCTAssertFalse(app.element("intent-note").exists)
        let chart = diagram(app)
        XCTAssertTrue(chart.waitForExistence(timeout: 10), "the diagram shows")
        waitForValue(chart, "loaded", timeout: 30)
        return chart.identifier
    }

    func testIntentTabShowsTheUnderstandingInLeadAndWorker() {
        let app = launchDemo()
        // The pricing page task is a subtask of the epic workflow, so its pills sit in the workflow thread.
        openLowThread(app, id: "demo-8")
        let lead = app.element("pill-demo-5")
        XCTAssertTrue(lead.waitForExistence(timeout: 10))
        lead.tap()
        XCTAssertTrue(app.buttons["Chat with Workflow"].waitForExistence(timeout: 10))
        let leadDiagram = checkUnderstanding(app)
        closeSidePanel(app)
        XCTAssertTrue(app.element("read-only-notice").waitForExistence(timeout: 10), "the thread screen shows again")

        let designer = app.element("pill-demo-6")
        XCTAssertTrue(designer.waitForExistence(timeout: 10))
        designer.tap()
        XCTAssertTrue(designer.waitForSelected(timeout: 10))
        let workerDiagram = checkUnderstanding(app)
        XCTAssertEqual(workerDiagram, leadDiagram)
    }

    func testPlainThreadSidePanelHasOnlyTheIntentTab() {
        let app = launchDemo()
        openLowThread(app, id: "demo-9")
        var sheet = openSidePanel(app)
        XCTAssertTrue(app.buttons["side-panel-tab-intent"].isSelected)
        XCTAssertFalse(app.buttons["side-panel-tab-workflow"].exists)
        let note = app.element("intent-note")
        XCTAssertTrue(note.waitForExistence(timeout: 10))
        XCTAssertEqual(note.label, "Not confirmed yet.")
        let first = sheet.staticTexts["Question 0"]
        XCTAssertTrue(first.waitForExistence(timeout: 10))
        XCTAssertLessThanOrEqual(note.frame.maxY, first.frame.minY)
        closeSidePanel(app)
        app.tapBack()

        openThread(app, id: "demo-1")
        sheet = openSidePanel(app)
        XCTAssertTrue(app.buttons["side-panel-tab-intent"].isSelected)
        XCTAssertFalse(app.buttons["side-panel-tab-workflow"].exists)
        XCTAssertTrue(sheet.staticTexts["Question 0"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.element("intent-note").exists)
        closeSidePanel(app)
        app.tapBack()

        openLowThread(app, id: "demo-18")
        _ = openSidePanel(app)
        XCTAssertTrue(app.buttons["side-panel-tab-intent"].isSelected)
        XCTAssertFalse(app.buttons["side-panel-tab-workflow"].exists)
        let empty = app.element("intent-note")
        XCTAssertTrue(empty.waitForExistence(timeout: 10))
        XCTAssertEqual(empty.label, "No intent yet. It shows the first message once there is one.")
    }

    func testIntentTabFollowsALiveChange() {
        let app = launchDemo()
        openLowThread(app, id: "demo-9")
        let field = app.element("composer-field")
        field.tap()
        field.typeText("Confirm it")
        app.buttons["send"].tap()
        _ = openSidePanel(app)
        let note = app.element("intent-note")
        XCTAssertTrue(note.waitForExistence(timeout: 5))
        XCTAssertEqual(note.label, "Not confirmed yet.")
        XCTAssertTrue(note.waitForNonExistence(timeout: 20), "the note goes once the task is confirmed")
        XCTAssertTrue(app.staticTexts["Release notes"].waitForExistence(timeout: 10))
        XCTAssertTrue(textContaining(app, "2.0 release notes").waitForExistence(timeout: 10))
        XCTAssertTrue(app.element("side-panel-sheet").exists, "the sheet stayed open")
    }
}
