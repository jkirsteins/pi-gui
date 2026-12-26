import XCTest

@MainActor
private struct QueueScreen {
    let app: XCUIApplication

    var field: XCUIElement { app.element("composer-field") }

    func item(_ text: String) -> XCUIElement {
        app.staticTexts.matching(
            NSPredicate(format: "identifier BEGINSWITH 'queued-' AND label == %@", text)
        ).firstMatch
    }

    func button(_ text: String, _ name: String) -> XCUIElement {
        let identifier = item(text).identifier
        return app.buttons["\(identifier.dropLast("-text".count))-\(name)"]
    }

    func type(_ text: String) {
        field.tap()
        field.typeText(text)
    }

    func replaceFieldText(_ old: String, with new: String) {
        field.tap()
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count) + new)
    }
}

extension DemoTests {
    func testQueuedMessagesShowAndActLikeTheDesktop() {
        let app = launchDemo()
        let title = app.element("thread-demo-19-title")
        var swipes = 0
        while !title.exists, swipes < 3 {
            app.swipeUp()
            swipes += 1
        }
        openThread(app, id: "demo-19")
        let screen = QueueScreen(app: app)
        let first = "Then update the changelog"
        let annotated = "Fix this line - 1 annotation"
        XCTAssertTrue(screen.item(first).waitForExistence(timeout: 10))
        XCTAssertTrue(screen.item(annotated).waitForExistence(timeout: 10))
        for name in ["steer", "edit", "delete"] {
            XCTAssertTrue(screen.button(first, name).exists, "\(name) shows on the first item")
        }
        XCTAssertTrue(screen.button(annotated, "steer").exists)
        XCTAssertTrue(screen.button(annotated, "delete").exists)
        XCTAssertFalse(screen.button(annotated, "edit").exists, "an annotated message has no Edit")

        queueAndEdit(screen)

        screen.button(first, "steer").tap()
        XCTAssertTrue(screen.item(first).waitForNonExistence(timeout: 10), "a steered message leaves the queue")
        XCTAssertTrue(app.staticTexts[first].waitForExistence(timeout: 10), "it shows in the transcript")
        screen.button(annotated, "delete").tap()
        XCTAssertTrue(screen.item(annotated).waitForNonExistence(timeout: 10), "a deleted message leaves the queue")
    }

    private func queueAndEdit(_ screen: QueueScreen) {
        let app = screen.app
        let field = screen.field
        screen.type("Add a test")
        XCTAssertTrue(app.buttons["queue"].waitForExistence(timeout: 5))
        app.buttons["queue"].tap()
        XCTAssertTrue(screen.item("Add a test").waitForExistence(timeout: 10), "the new message shows in the queue")
        XCTAssertEqual(field.value as? String ?? "", field.placeholderValue ?? "", "the field is empty")

        screen.type("draft")
        screen.button("Add a test", "edit").tap()
        XCTAssertTrue(app.element("queued-editing").waitForExistence(timeout: 10))
        XCTAssertEqual(field.value as? String, "Add a test")
        screen.replaceFieldText("Add a test", with: "Add two tests")
        app.buttons["queue"].tap()
        XCTAssertTrue(screen.item("Add two tests").waitForExistence(timeout: 10))
        XCTAssertTrue(screen.item("Add a test").waitForNonExistence(timeout: 10))
        XCTAssertTrue(app.element("queued-editing").waitForNonExistence(timeout: 10))

        screen.type("draft")
        screen.button("Add two tests", "edit").tap()
        XCTAssertTrue(app.element("queued-editing").waitForExistence(timeout: 10))
        app.buttons["queued-edit-cancel"].tap()
        XCTAssertTrue(app.element("queued-editing").waitForNonExistence(timeout: 10))
        XCTAssertEqual(field.value as? String, "draft")
        XCTAssertTrue(screen.item("Add two tests").exists)
    }
}
