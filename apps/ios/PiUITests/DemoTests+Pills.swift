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
        XCTAssertTrue(app.buttons["Chat with Workflow"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.textFields["composer-field"].exists)
        XCTAssertEqual(subtask.label, "Lead")
        XCTAssertTrue(subtask.isSelected)
        XCTAssertEqual(lead.label, "Workflow")
        XCTAssertLessThan(lead.frame.minX, subtask.frame.minX)
        XCTAssertEqual(lead.frame.midY, subtask.frame.midY, accuracy: 1)
        XCTAssertTrue(designer.waitForNonExistence(timeout: 10))
    }

    func testWorkflowRowsShowTheTagAndProgress() {
        let app = launchDemo()
        let plainTitle = app.element("thread-demo-1-title")
        XCTAssertTrue(plainTitle.waitForExistence(timeout: 10))
        XCTAssertFalse(app.element("thread-demo-1-workflow").exists)
        XCTAssertFalse(app.element("thread-demo-1-progress").exists)

        func revealRow(_ id: String) {
            let title = app.element("thread-\(id)-title")
            var swipes = 0
            while !title.isHittable, swipes < 3 {
                app.swipeUp()
                swipes += 1
            }
        }

        revealRow("demo-8")
        XCTAssertFalse(app.element("thread-demo-8-stage").exists)
        XCTAssertFalse(app.element("thread-demo-8-task").exists)
        let title8 = app.element("thread-demo-8-title")
        let tag8 = app.element("thread-demo-8-workflow")
        let line8 = app.element("thread-demo-8-progress")
        XCTAssertTrue(tag8.waitForExistence(timeout: 10))
        XCTAssertTrue(line8.waitForExistence(timeout: 10))
        XCTAssertEqual(tag8.label, "Workflow")
        XCTAssertEqual(line8.label, "1 of 2 merged - 1 needs you")
        XCTAssertGreaterThanOrEqual(line8.frame.minY, title8.frame.maxY - 1)
        XCTAssertTrue(
            tag8.frame.minX >= title8.frame.maxX - 1 || tag8.frame.minY >= title8.frame.maxY - 1)

        revealRow("demo-12")
        let tag12 = app.element("thread-demo-12-workflow")
        let line12 = app.element("thread-demo-12-progress")
        let stage12 = app.element("thread-demo-12-stage")
        XCTAssertTrue(tag12.waitForExistence(timeout: 10))
        XCTAssertTrue(line12.waitForExistence(timeout: 10))
        XCTAssertTrue(stage12.waitForExistence(timeout: 10))
        XCTAssertEqual(line12.label, "0 of 1 merged - 1 running")
        XCTAssertLessThan(tag12.frame.maxX, stage12.frame.minX + 1)
        XCTAssertEqual(tag12.frame.midY, stage12.frame.midY, accuracy: 2)
    }

    func testWorkflowRowShowsTheTagAndProgressAtAccessibilitySize() {
        let app = launchDemo(arguments: [
            "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL",
        ])
        XCTAssertTrue(app.element("thread-demo-1-title").waitForExistence(timeout: 10))
        let title = app.element("thread-demo-8-title")
        var swipes = 0
        while !(title.exists && title.isHittable), swipes < 10 {
            app.swipeUp()
            swipes += 1
        }
        XCTAssertTrue(title.exists)
        let tag = app.element("thread-demo-8-workflow")
        let line = app.element("thread-demo-8-progress")
        XCTAssertTrue(tag.waitForExistence(timeout: 10))
        XCTAssertTrue(line.waitForExistence(timeout: 10))
        XCTAssertEqual(tag.label, "Workflow")
        XCTAssertEqual(line.label, "1 of 2 merged - 1 needs you")
        XCTAssertGreaterThanOrEqual(tag.frame.minY, title.frame.maxY - 1)
        XCTAssertGreaterThanOrEqual(line.frame.minY, title.frame.maxY - 1)
    }

    func testPlainRowAddsNoBadgeSpaceAtNormalSize() {
        let app = launchDemo()
        XCTAssertTrue(app.element("thread-demo-1-title").waitForExistence(timeout: 10))
        let title = app.element("thread-demo-4-title")
        var swipes = 0
        while !(title.exists && title.isHittable), swipes < 3 {
            app.swipeUp()
            swipes += 1
        }
        XCTAssertTrue(title.exists)
        XCTAssertFalse(app.element("thread-demo-4-workflow").exists)
        XCTAssertFalse(app.element("thread-demo-4-progress").exists)
        XCTAssertFalse(app.element("thread-demo-4-stage").exists)
        XCTAssertEqual(
            app.element("thread-demo-4").frame.height, 44, accuracy: 1,
            "a plain one-line row keeps the minimum row height")
    }

    func testPlainRowAddsNoBadgeSpaceAtAccessibilitySize() {
        let app = launchDemo(arguments: [
            "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL",
        ])
        let title = app.element("thread-demo-4-title")
        let row = app.element("thread-demo-4")
        XCTAssertTrue(app.element("thread-demo-1-title").waitForExistence(timeout: 10))
        var swipes = 0
        while !(title.exists && title.isHittable), swipes < 5 {
            app.swipeUp()
            swipes += 1
        }
        XCTAssertTrue(title.exists)
        XCTAssertGreaterThan(title.frame.height, 44, "the title is taller than the minimum row height")
        XCTAssertEqual(
            row.frame.maxY, title.frame.maxY, accuracy: 1,
            "a row with no stage and no progress ends at its title")
    }

    func testWorkerPillsShowTheirModelMark() {
        let app = launchDemo()
        openWorkflowAndCheckPills(app).tap()
        let claude = app.element("pill-demo-6-model-mark")
        let openAI = app.element("pill-demo-7-model-mark")
        XCTAssertTrue(claude.waitForExistence(timeout: 10))
        XCTAssertTrue(openAI.waitForExistence(timeout: 10))
        XCTAssertEqual(claude.label, "Claude model")
        XCTAssertEqual(openAI.label, "OpenAI model")
        for (mark, pill) in [(claude, "pill-demo-6"), (openAI, "pill-demo-7")] {
            let frame = app.element(pill).frame
            XCTAssertTrue(frame.contains(mark.frame), "\(pill) holds its mark")
            XCTAssertGreaterThan(mark.frame.minX, frame.midX, "\(pill) draws the mark after the label")
        }
        XCTAssertEqual(app.element("pill-demo-6").label, "Designer")
        XCTAssertEqual(app.element("pill-demo-7").label, "Implementer")
        XCTAssertFalse(app.element("pill-demo-5-model-mark").exists)
        XCTAssertFalse(app.element("pill-demo-8-model-mark").exists)

        claude.tap()
        XCTAssertTrue(app.element("pill-demo-6").waitForSelected(timeout: 10))
        XCTAssertTrue(app.buttons["Chat with Workflow"].waitForExistence(timeout: 10))

        app.tapBack()
        let title = app.element("thread-demo-9-title")
        var swipes = 0
        while !title.isHittable, swipes < 3 {
            app.swipeUp()
            swipes += 1
        }
        openThread(app, id: "demo-9")
        let helper = app.element("pill-demo-10-model-mark")
        XCTAssertTrue(helper.waitForExistence(timeout: 10))
        XCTAssertEqual(helper.label, "Model")
        XCTAssertFalse(app.element("pill-demo-9-model-mark").exists)
    }

    func testArchivedWorkflowLeadIsListedAndReadOnly() {
        let app = launchDemo()
        let title = app.element("thread-demo-15-title")
        var swipes = 0
        while !title.isHittable, swipes < 3 {
            app.swipeUp()
            swipes += 1
        }
        XCTAssertTrue(title.waitForExistence(timeout: 10))
        title.tap()
        let notice = app.element("read-only-notice")
        XCTAssertTrue(notice.waitForExistence(timeout: 10))
        XCTAssertEqual(
            notice.label,
            "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.")
        XCTAssertFalse(app.element("chat-with-lead").exists)
        XCTAssertFalse(app.element("composer-field").exists)
        XCTAssertEqual(app.element("pill-demo-15").label, "Lead")
        XCTAssertEqual(app.element("pill-demo-16").label, "Designer")
        XCTAssertFalse(app.buttons["Workflow"].exists)
    }

    func checkWorkflowPillRow(flow: XCUIElement, pills: [XCUIElement]) {
        let all = [flow] + pills
        for pill in all { XCTAssertTrue(pill.waitForExistence(timeout: 10)) }
        XCTAssertEqual(all.map(\.label), ["Workflow", "Lead", "Designer", "Implementer"])
        for (left, right) in zip(all, all.dropFirst()) { XCTAssertLessThan(left.frame.minX, right.frame.minX) }
        for pill in pills { XCTAssertEqual(flow.frame.midY, pill.frame.midY, accuracy: 1) }
    }

    func checkWorkflowReadOnly(
        _ app: XCUIApplication, flow: XCUIElement, pills: [XCUIElement], selected: XCUIElement
    ) {
        let notice = app.element("read-only-notice")
        XCTAssertTrue(notice.waitForExistence(timeout: 10))
        XCTAssertEqual(
            notice.label,
            "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.")
        XCTAssertTrue(app.buttons["Chat with Workflow"].exists)
        XCTAssertFalse(app.buttons["Chat with Lead"].exists)
        XCTAssertFalse(app.textFields["composer-field"].exists)
        for pill in pills { XCTAssertEqual(pill.isSelected, pill == selected) }
        XCTAssertFalse(flow.isSelected)
        XCTAssertLessThanOrEqual(flow.frame.maxY, notice.frame.minY, "the pills sit above the notice")
    }
}
