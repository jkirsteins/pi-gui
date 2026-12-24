import XCTest

extension DemoTests {
    private func openEpicPanel(_ app: XCUIApplication) {
        openLowThread(app, id: "demo-8")
        _ = openSidePanel(app)
    }

    private func checkBoardRows(_ app: XCUIApplication) {
        let values = [
            "TASK-30.1": "Needs you",
            "TASK-30.3": "Failed",
            "TASK-30.4": "Waiting on TASK-30.1",
            "TASK-30.5": "Blocked: TASK-30.3 ended without a merge",
            "TASK-30.6": "Ready - queued",
        ]
        for (task, value) in values {
            XCTAssertEqual(app.element("workflow-row-\(task)").value as? String, value, task)
        }
        XCTAssertEqual(app.element("workflow-error-TASK-30.3").label, "The checks failed: 2 tests did not pass.")
        XCTAssertFalse(app.element("workflow-row-TASK-30.2").exists)
        XCTAssertEqual(app.element("workflow-done-fold-1").label, "1 done")
    }

    func testWorkflowSidePanelOpensOnTheBoard() {
        let app = launchDemo()
        openEpicPanel(app)
        let intent = app.buttons["side-panel-tab-intent"]
        let workflow = app.buttons["side-panel-tab-workflow"]
        XCTAssertTrue(workflow.waitForExistence(timeout: 10))
        XCTAssertTrue(intent.exists)
        XCTAssertLessThan(intent.frame.minX, workflow.frame.minX)
        XCTAssertTrue(workflow.isSelected)
        XCTAssertFalse(intent.isSelected)

        XCTAssertTrue(app.staticTexts["Workflow: TASK-30"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.element("workflow-done").label, "1 of 6 done")
        XCTAssertTrue(app.staticTexts["1 needs you"].exists)
        XCTAssertTrue(app.staticTexts["1 failed"].exists)
        XCTAssertEqual(app.element("workflow-slots").label, "1 of 1 slots in use")

        let failed = app.element("workflow-attention-TASK-30.3")
        let needs = app.element("workflow-attention-TASK-30.1")
        XCTAssertTrue(failed.label.contains("TASK-30.3 failed"))
        XCTAssertTrue(needs.label.contains("TASK-30.1 needs you"))
        XCTAssertLessThan(failed.frame.minY, needs.frame.minY)

        let one = app.element("workflow-step-1")
        let two = app.element("workflow-step-2")
        XCTAssertTrue(one.label.contains("Plans and prices") && one.label.contains("1 of 3 done"))
        XCTAssertTrue(two.label.contains("Checkout") && two.label.contains("0 of 3 done"))
        XCTAssertEqual(one.value as? String, "expanded")
        XCTAssertEqual(two.value as? String, "expanded")

        checkBoardRows(app)

        let designs = app.element("workflow-designs")
        XCTAssertTrue(designs.exists)
        XCTAssertTrue(designs.staticTexts["Designs ready for approval"].exists)
        XCTAssertTrue(designs.staticTexts["Add a pricing page"].exists)
        XCTAssertEqual(app.buttons["workflow-approve"].label, "Approve 1 design")

        app.element("workflow-done-fold-1").tap()
        XCTAssertEqual(app.element("workflow-row-TASK-30.2").value as? String, "Done")
        two.tap()
        XCTAssertEqual(two.value as? String, "collapsed")
        XCTAssertTrue(app.element("workflow-row-TASK-30.4").waitForNonExistence(timeout: 10))
        intent.tap()
        XCTAssertTrue(intent.waitForSelected(timeout: 10))
        XCTAssertTrue(app.staticTexts["Question 0"].waitForExistence(timeout: 10))
    }

    func testWorkflowSidePanelOpensASubtaskLead() {
        let app = launchDemo()
        openEpicPanel(app)
        XCTAssertFalse(app.element("workflow-row-TASK-30.3").isEnabled)
        app.element("workflow-row-TASK-30.1").tap()
        XCTAssertTrue(app.element("side-panel-sheet").waitForNonExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Chat with Workflow"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.element("pill-demo-5").waitForSelected(timeout: 10))

        app.element("pill-demo-8").tap()
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
        _ = openSidePanel(app)
        app.element("workflow-attention-TASK-30.1").tap()
        XCTAssertTrue(app.element("side-panel-sheet").waitForNonExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Chat with Workflow"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.element("pill-demo-5").waitForSelected(timeout: 10))
    }

    func testWorkflowSidePanelApprovesTheListedDesigns() {
        let app = launchDemo()
        openEpicPanel(app)
        let approve = app.buttons["workflow-approve"]
        XCTAssertTrue(approve.waitForExistence(timeout: 10))
        approve.tap()
        XCTAssertTrue(app.element("workflow-designs").waitForNonExistence(timeout: 10))
        let row = app.element("workflow-row-TASK-30.1")
        XCTAssertEqual(row.value as? String, "Running")
        XCTAssertFalse(app.element("workflow-attention-TASK-30.1").exists)
        XCTAssertTrue(app.staticTexts["1 running"].exists)
        XCTAssertFalse(textContaining(app, "needs you").exists)
        XCTAssertTrue(app.element("side-panel-sheet").exists)
        XCTAssertTrue(app.buttons["side-panel-tab-workflow"].isSelected)
    }
}
