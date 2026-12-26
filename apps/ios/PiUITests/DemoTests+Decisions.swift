import CoreGraphics
import XCTest

extension DemoTests {
    /// The color of a pixel near the top right of the element's screenshot, where it holds no text.
    private func background(of element: XCUIElement) -> [UInt8] {
        let image = element.screenshot().image
        guard let full = image.cgImage else { return [] }
        var pixel = [UInt8](repeating: 0, count: 4)
        let column = Int(Double(full.width) * 0.95)
        let row = Int(4 * image.scale)
        guard let cropped = full.cropping(to: CGRect(x: column, y: row, width: 1, height: 1)),
            let context = CGContext(
                data: &pixel, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return [] }
        context.draw(cropped, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        return pixel
    }

    private func revealThread(_ app: XCUIApplication, id: String) {
        let title = app.element("thread-\(id)-title")
        var swipes = 0
        while !title.isHittable, swipes < 6 {
            app.swipeUp()
            swipes += 1
        }
        openThread(app, id: id)
    }

    func testDecisionEntryStandsOut() {
        let app = launchDemo()
        revealThread(app, id: "demo-17")
        let entry = app.element("decision-entry")
        XCTAssertTrue(entry.waitForExistence(timeout: 10), "the lead thread shows a decision entry")
        for text in ["Decided by the lead", "Questions", "What:", "Why:", "Cost:", "Impact:"] {
            XCTAssertTrue(entry.label.contains(text), "the entry says \(text): \(entry.label)")
        }
        XCTAssertEqual(
            app.descendants(matching: .any).matching(identifier: "decision-entry").count, 1,
            "one decision entry")
        let reply = app.otherElements["message-4"]
        XCTAssertTrue(reply.waitForExistence(timeout: 10), "the reply next to the entry shows")
        XCTAssertFalse(
            reply.descendants(matching: .any).matching(identifier: "decision-entry").firstMatch.exists,
            "the entry is not inside a reply")
        let entryColor = background(of: entry)
        let replyColor = background(of: reply)
        XCTAssertEqual(entryColor.count, 4)
        XCTAssertNotEqual(entryColor, replyColor, "the entry has a background of its own")
        app.tapBack()

        revealThread(app, id: "demo-8")
        let workflow = app.element("decision-entry")
        XCTAssertTrue(workflow.waitForExistence(timeout: 10), "the workflow thread shows a decision entry")
        XCTAssertTrue(workflow.label.contains("Decided by the workflow lead"), workflow.label)
        XCTAssertTrue(workflow.label.contains("TASK-1.2"), workflow.label)
    }

    private func value(_ app: XCUIApplication, _ type: String) -> XCUIElement {
        app.element("decision-value-\(type)")
    }

    func testDecisionSettingsPinResetAndDefaults() {
        let app = launchDemo()
        revealThread(app, id: "demo-17")
        let button = app.buttons["thread-decisions"]
        XCTAssertTrue(button.waitForExistence(timeout: 10), "the lead thread has a Decisions button")
        button.tap()
        XCTAssertTrue(app.element("decision-row-done").waitForExistence(timeout: 10))
        XCTAssertEqual(
            app.descendants(matching: .any).matching(
                NSPredicate(format: "identifier BEGINSWITH 'decision-row-'")
            ).count, 11, "one row per decision type")

        app.buttons["decision-pick-done-lead"].tap()
        waitForLabel(value(app, "done"), equals: "Lead decides", timeout: 10)
        XCTAssertTrue(app.element("decision-pinned-done").waitForExistence(timeout: 10), "the pick is pinned")

        app.buttons["decision-pick-done-default"].tap()
        waitForLabel(value(app, "done"), equals: "Ask me", timeout: 10)
        XCTAssertTrue(app.element("decision-pinned-done").waitForNonExistence(timeout: 10), "the pin is gone")
        app.buttons["decisions-done"].tap()
        XCTAssertTrue(app.element("decision-row-done").waitForNonExistence(timeout: 10), "the sheet closes")
        app.tapBack()

        let project = app.buttons["project-decisions-demo-pi-gui"]
        XCTAssertTrue(project.waitForExistence(timeout: 10), "the project header has Lead decisions")
        project.tap()
        XCTAssertTrue(app.element("decision-row-question").waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["decision-pick-question-default"].exists, "a project has no pin to reset")
        app.buttons["decision-pick-question-lead"].tap()
        waitForLabel(value(app, "question"), equals: "Lead decides", timeout: 10)
        app.buttons["decisions-done"].tap()
        XCTAssertTrue(app.element("decision-row-question").waitForNonExistence(timeout: 10))

        revealThread(app, id: "demo-17")
        app.buttons["thread-decisions"].tap()
        waitForLabel(value(app, "question"), equals: "Lead decides", timeout: 10)
        XCTAssertFalse(app.element("decision-pinned-question").exists, "the thread follows the project default")
    }
}
