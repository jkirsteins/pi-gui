import XCTest

extension DesktopE2ETests {
    // In the open thread of a task lead: the decisions are a tab of the side panel, not a button of
    // the top bar. Pins "Other questions", then resets it, so the desktop ends as it started.
    func checkDecisionsTab(_ app: XCUIApplication) {
        XCTAssertFalse(app.element("thread-decisions").exists, "the top bar has no Decisions button")
        app.buttons["side-panel-button"].tap()
        let tab = app.element("side-panel-tab-decisions")
        XCTAssertTrue(tab.waitForExistence(timeout: 30))
        XCTAssertTrue(app.element("side-panel-tab-intent").isSelected)
        XCTAssertFalse(app.element("decision-row-question").exists)
        tab.tap()
        let value = app.element("decision-value-question")
        waitForLabel(value, equals: "Ask me", timeout: 30)
        XCTAssertTrue(tab.isSelected)
        XCTAssertFalse(app.element("decision-pinned-question").exists)
        app.buttons["decision-pick-question-lead"].tap()
        waitForLabel(value, equals: "Lead decides", timeout: 30)
        XCTAssertTrue(app.element("decision-pinned-question").waitForExistence(timeout: 30))
        app.buttons["decision-pick-question-default"].tap()
        waitForLabel(value, equals: "Ask me", timeout: 30)
        XCTAssertTrue(app.element("decision-pinned-question").waitForNonExistence(timeout: 30))
        app.element("side-panel-tab-intent").tap()
        XCTAssertTrue(app.element("decision-row-question").waitForNonExistence(timeout: 10))
        app.buttons["side-panel-done"].tap()
        XCTAssertTrue(app.buttons["side-panel-done"].waitForNonExistence(timeout: 10))
    }
}
