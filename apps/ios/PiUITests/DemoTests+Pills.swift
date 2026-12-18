import XCTest

extension DemoTests {
    func testLeadThatRunsAWorkflowShowsBothListsInOneRow() {
        let app = launchDemo()
        let title = app.element("thread-demo-12-title")
        var swipes = 0
        while !title.isHittable, swipes < 3 {
            app.swipeUp()
            swipes += 1
        }
        openThread(app, id: "demo-12")
        let lead = app.element("pill-demo-12")
        let designer = app.element("pill-demo-13")
        let subtask = app.element("pill-demo-14")
        for pill in [lead, designer, subtask] {
            XCTAssertTrue(pill.waitForExistence(timeout: 10))
        }
        XCTAssertEqual(lead.label, "Lead")
        XCTAssertEqual(designer.label, "Designer")
        XCTAssertEqual(subtask.label, "TASK-40.1")
        XCTAssertLessThan(lead.frame.minX, designer.frame.minX)
        XCTAssertLessThan(designer.frame.minX, subtask.frame.minX)
        XCTAssertEqual(lead.frame.midY, designer.frame.midY, accuracy: 1)
        XCTAssertEqual(lead.frame.midY, subtask.frame.midY, accuracy: 1)
        XCTAssertLessThanOrEqual(lead.frame.maxY, app.textFields["composer-field"].frame.minY)
        XCTAssertTrue(lead.isSelected)
        XCTAssertFalse(designer.isSelected)
        XCTAssertFalse(subtask.isSelected)
        XCTAssertFalse(app.buttons["Workflow"].exists)

        designer.tap()
        XCTAssertTrue(app.buttons["Chat with Lead"].waitForExistence(timeout: 10))
        XCTAssertTrue(designer.isSelected)
        XCTAssertTrue(lead.exists)
        XCTAssertTrue(subtask.exists)
        XCTAssertEqual(lead.label, "Lead")
        XCTAssertEqual(subtask.label, "TASK-40.1")
        XCTAssertFalse(app.textFields["composer-field"].exists)

        subtask.tap()
        XCTAssertTrue(app.textFields["composer-field"].waitForExistence(timeout: 10))
        XCTAssertEqual(subtask.label, "Lead")
        XCTAssertTrue(subtask.isSelected)
        XCTAssertTrue(designer.waitForNonExistence(timeout: 10))
    }
}
