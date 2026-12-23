import XCTest

extension DemoTests {
    func testNewThreadSheetTypingDoesNotCrash() {
        let app = launchDemo()
        let newThread = app.buttons["new-thread"]
        XCTAssertTrue(newThread.waitForExistence(timeout: 10))
        newThread.tap()
        let project = app.element("new-thread-project-demo-pi-gui")
        XCTAssertTrue(project.waitForExistence(timeout: 10))
        project.tap()
        let field = app.element("new-thread-field")
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        for round in 1...50 {
            field.typeText("hello world ")
            XCTAssertEqual(app.state, .runningForeground, "round \(round)")
        }
        XCTAssertTrue(field.exists)
        XCTAssertTrue(app.buttons["new-thread-send"].isEnabled)
    }
}
