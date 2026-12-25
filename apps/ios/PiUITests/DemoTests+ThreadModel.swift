import XCTest

extension DemoTests {
    func testComposerPicksModelAndThinking() {
        let app = launchDemo()
        openThread(app, id: "demo-1")
        let model = app.element("composer-model")
        let thinking = app.element("composer-thinking")
        XCTAssertTrue(model.waitForExistence(timeout: 10))
        XCTAssertTrue(thinking.waitForExistence(timeout: 10))
        waitForLabel(model, equals: "demo:large", timeout: 10)
        waitForLabel(thinking, equals: "medium", timeout: 10)
        XCTAssertTrue(app.buttons["Stop"].exists)
        XCTAssertFalse(model.isEnabled)
        XCTAssertFalse(thinking.isEnabled)

        XCTAssertTrue(app.buttons["Send"].waitForExistence(timeout: 60), "the reply finishes")
        let enabled = NSPredicate(format: "isEnabled == true")
        expectation(for: enabled, evaluatedWith: model)
        expectation(for: enabled, evaluatedWith: thinking)
        waitForExpectations(timeout: 10)

        model.tap()
        app.buttons["Fast model"].tap()
        thinking.tap()
        app.buttons["high"].tap()
        waitForLabel(model, equals: "demo:fast", timeout: 10)
        waitForLabel(thinking, equals: "high", timeout: 10)

        model.tap()
        let sameId = app.buttons.matching(NSPredicate(format: "label == %@", "Fast model"))
        XCTAssertTrue(app.buttons["Fast model"].waitForExistence(timeout: 5))
        XCTAssertEqual(sameId.count, 1, "one row for the same model id of the first provider")
        let other = app.buttons["Other: Fast model"]
        XCTAssertTrue(other.waitForExistence(timeout: 5), "the row of the second provider shows")
        other.tap()
        waitForLabel(model, equals: "other:fast", timeout: 10)
    }

    func testProjectHeaderButtonsFireAlone() {
        let app = launchDemo()
        let plus = app.buttons["project-new-thread-demo-app"]
        XCTAssertTrue(plus.waitForExistence(timeout: 10))
        plus.tap()
        let cancel = app.buttons["new-thread-cancel"]
        XCTAssertTrue(cancel.waitForExistence(timeout: 10), "the New thread sheet shows")
        cancel.tap()
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 10), "the New thread sheet closes")
        XCTAssertFalse(app.buttons["run-menu-close"].waitForExistence(timeout: 3), "no Run sheet follows")

        let run = app.buttons["project-run-demo-app"]
        XCTAssertTrue(run.waitForExistence(timeout: 10))
        run.tap()
        let close = app.buttons["run-menu-close"]
        XCTAssertTrue(close.waitForExistence(timeout: 10), "the Run sheet shows")
        XCTAssertFalse(cancel.exists, "the New thread sheet does not show")
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 10), "the Run sheet closes")
        XCTAssertFalse(cancel.waitForExistence(timeout: 3), "no New thread sheet follows")
        XCTAssertFalse(close.exists, "no Run sheet follows")
    }
}
