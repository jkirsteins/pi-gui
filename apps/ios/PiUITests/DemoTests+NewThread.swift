import XCTest

extension DemoTests {
    func testNewThreadSheetAndProjectIcons() {
        let app = launchDemo()
        waitForValue(app.element("list-icon-demo-pi-gui"), "image", timeout: 15)
        XCTAssertEqual(app.element("list-icon-demo-website").value as? String, "folder")

        let newThread = app.buttons["new-thread"]
        XCTAssertTrue(newThread.waitForExistence(timeout: 10))
        newThread.tap()
        waitForValue(app.element("picker-icon-demo-pi-gui"), "image", timeout: 15)
        XCTAssertEqual(app.element("picker-icon-demo-website").value as? String, "folder")

        app.element("new-thread-project-demo-website").tap()
        XCTAssertTrue(app.element("new-thread-environment").waitForNonExistence(timeout: 5))
        XCTAssertFalse(app.element("new-thread-kind").exists)

        app.element("new-thread-project-demo-pi-gui").tap()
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
