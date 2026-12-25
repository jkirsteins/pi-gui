import XCTest

extension DemoTests {
    func testNewThreadSheetAndProjectIcons() {
        let app = launchDemo()
        waitForValue(app.element("list-icon-demo-app"), "image", timeout: 15)
        XCTAssertEqual(app.element("list-icon-demo-website").value as? String, "folder")

        let newThread = app.buttons["new-thread"]
        XCTAssertTrue(newThread.waitForExistence(timeout: 10))
        newThread.tap()
        waitForValue(app.element("picker-icon-demo-app"), "image", timeout: 15)
        XCTAssertEqual(app.element("picker-icon-demo-website").value as? String, "folder")

        app.element("new-thread-project-demo-website").tap()
        XCTAssertTrue(app.element("new-thread-environment").waitForNonExistence(timeout: 5))
        XCTAssertFalse(app.element("new-thread-kind").exists)

        app.element("new-thread-project-demo-app").tap()
        let environment = app.element("new-thread-environment")
        let kind = app.element("new-thread-kind")
        XCTAssertTrue(environment.waitForExistence(timeout: 5))
        XCTAssertTrue(environment.buttons["Worktree"].isSelected)
        XCTAssertTrue(kind.buttons["Spec"].isSelected)
        environment.buttons["Local"].tap()
        XCTAssertTrue(kind.waitForNonExistence(timeout: 5))
        environment.buttons["Worktree"].tap()
        XCTAssertTrue(kind.waitForExistence(timeout: 5))

        let send = app.buttons["new-thread-send"]
        XCTAssertTrue(send.exists)
        XCTAssertFalse(send.isEnabled)
        let field = app.element("new-thread-field")
        field.tap()
        field.typeText("fail")
        XCTAssertTrue(send.isEnabled)
        send.tap()
        let error = app.element("new-thread-error")
        XCTAssertTrue(error.waitForExistence(timeout: 10))
        XCTAssertEqual(error.label, "The demo refused this start.")
        XCTAssertTrue(field.exists, "the sheet stays open")

        field.tap()
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 4))
        field.typeText("Build it")
        kind.buttons["Plan"].tap()
        send.tap()
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
        XCTAssertTrue(app.navigationBars["Build it"].exists)
        XCTAssertTrue(field.waitForNonExistence(timeout: 10), "the sheet closed")
    }

    func testNewThreadAttachmentsModelAndThinking() {
        var app = launchDemo(environment: ["PI_TEST_NEW_THREAD": "attachments"])
        var newThread = app.buttons["new-thread"]
        XCTAssertTrue(newThread.waitForExistence(timeout: 10))
        newThread.tap()
        let attach = app.element("new-thread-attach")
        XCTAssertTrue(attach.waitForExistence(timeout: 10))
        XCTAssertTrue(attach.isEnabled)
        XCTAssertEqual(app.element("attachment-1").label, "photo.jpg")
        XCTAssertTrue(app.element("attachment-2").label.contains("notes.txt"))
        XCTAssertTrue(app.buttons["new-thread-send"].isEnabled, "attachments alone can be sent")
        app.terminate()

        app = launchDemo()
        newThread = app.buttons["new-thread"]
        XCTAssertTrue(newThread.waitForExistence(timeout: 10))
        newThread.tap()
        app.element("new-thread-project-demo-app").tap()
        let model = app.element("new-thread-model")
        let thinking = app.element("new-thread-thinking")
        XCTAssertTrue(model.waitForExistence(timeout: 10))
        waitForLabel(model, equals: "Default (Large model)", timeout: 10)
        waitForLabel(thinking, equals: "Default (medium)", timeout: 10)

        model.tap()
        app.buttons["Fast model"].tap()
        thinking.tap()
        app.buttons["high"].tap()
        waitForLabel(thinking, equals: "high", timeout: 10)
        waitForLabel(model, equals: "Fast model", timeout: 10)
        let field = app.element("new-thread-field")
        XCTAssertTrue(field.isHittable)
        field.tap()
        field.typeText("Use fast model")
        app.buttons["new-thread-send"].tap()
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
        XCTAssertTrue(app.navigationBars["Use fast model"].exists)
        XCTAssertEqual(app.element("composer-model").label, "demo:fast")
        XCTAssertEqual(app.element("composer-thinking").label, "high")
    }

    func testNewThreadModelsWithTheSameIdFromTwoProviders() {
        let app = launchDemo()
        let newThread = app.buttons["new-thread"]
        XCTAssertTrue(newThread.waitForExistence(timeout: 10))
        newThread.tap()
        app.element("new-thread-project-demo-app").tap()
        let model = app.element("new-thread-model")
        XCTAssertTrue(model.waitForExistence(timeout: 10))
        waitForLabel(model, equals: "Default (Large model)", timeout: 10)

        model.tap()
        XCTAssertTrue(app.buttons["Other: Fast model"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.buttons.matching(identifier: "Fast model").count, 1)
        XCTAssertEqual(app.buttons.matching(identifier: "Other: Fast model").count, 1)
        app.buttons["Fast model"].tap()
        waitForLabel(model, equals: "Fast model", timeout: 10)

        model.tap()
        app.buttons["Other: Fast model"].tap()
        waitForLabel(model, equals: "Other: Fast model", timeout: 10)
        let field = app.element("new-thread-field")
        XCTAssertTrue(field.isHittable)
        field.tap()
        field.typeText("Use the other provider")
        app.buttons["new-thread-send"].tap()
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
        XCTAssertEqual(app.element("composer-model").label, "other:fast")
    }

    func testNewThreadFieldStaysAboveTheKeyboard() {
        let app = launchDemo(
            arguments: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"])
        let newThread = app.buttons["new-thread"]
        XCTAssertTrue(newThread.waitForExistence(timeout: 10))
        newThread.tap()
        let field = app.element("new-thread-field")
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 10))

        var heights: [CGFloat] = []
        for line in 1...10 {
            field.typeText("line \(line)\n")
            Thread.sleep(forTimeInterval: 0.5)
            heights.append(field.frame.height)
        }
        for line in 3...9 {
            XCTAssertGreaterThan(
                heights[line - 1], heights[line - 2], "after line \(line) the field grows: \(heights)")
        }
        XCTAssertLessThanOrEqual(
            field.frame.maxY, app.keyboards.firstMatch.frame.minY, "the field's bottom is above the keyboard")
    }
}
