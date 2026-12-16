import XCTest

@MainActor
final class DemoTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    private func launchDemo() -> XCUIApplication {
        let app = XCUIApplication()
        app.launch()
        let demo = app.buttons["Try demo"]
        XCTAssertTrue(demo.waitForExistence(timeout: 20))
        demo.tap()
        waitForLabel(app.staticTexts["banner-title"], equals: "Demo", timeout: 10)
        return app
    }

    private func openThread(_ app: XCUIApplication, id: String) {
        let row = app.buttons["thread-\(id)"]
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.tap()
        XCTAssertTrue(app.textFields["composer-field"].waitForExistence(timeout: 10))
    }

    func testThreadListGroupsByProject() {
        let app = launchDemo()
        let offline = app.buttons["thread-demo-1"]
        let dark = app.buttons["thread-demo-2"]
        let form = app.buttons["thread-demo-3"]
        let deps = app.buttons["thread-demo-4"]
        for row in [offline, dark, form, deps] {
            XCTAssertTrue(row.waitForExistence(timeout: 10))
        }
        for part in ["Add an offline banner", "Running", "build", "TASK-12"] {
            XCTAssertTrue(offline.label.contains(part), "\(part) in \(offline.label)")
        }
        XCTAssertFalse(offline.label.contains("Needs you"))
        for part in ["Approve the dark mode design", "design", "TASK-15", "Needs you"] {
            XCTAssertTrue(dark.label.contains(part), "\(part) in \(dark.label)")
        }
        XCTAssertFalse(dark.label.contains("Running"))
        for part in ["Fix the contact form", "review"] {
            XCTAssertTrue(form.label.contains(part), "\(part) in \(form.label)")
        }
        for part in ["Update dependencies", "Failed"] {
            XCTAssertTrue(deps.label.contains(part), "\(part) in \(deps.label)")
        }

        let piGui = app.staticTexts["pi-gui"]
        let website = app.staticTexts["website"]
        XCTAssertTrue(piGui.exists)
        XCTAssertTrue(website.exists)
        XCTAssertLessThan(piGui.frame.maxY, offline.frame.minY + 1)
        XCTAssertGreaterThan(website.frame.minY, offline.frame.maxY - 1)
        XCTAssertGreaterThan(website.frame.minY, dark.frame.maxY - 1)
        XCTAssertLessThan(website.frame.maxY, form.frame.minY + 1)
        XCTAssertLessThan(website.frame.maxY, deps.frame.minY + 1)
    }

    func testOpenThreadStreamsAndLoadsOlder() {
        let app = launchDemo()
        openThread(app, id: "demo-1")
        let last = app.otherElements["message-44"]
        XCTAssertTrue(last.waitForExistence(timeout: 10))
        let firstHeight = last.frame.height
        XCTAssertTrue(app.buttons["Steer"].exists)
        XCTAssertTrue(app.buttons["Queue"].exists)
        XCTAssertTrue(app.buttons["Stop"].exists)
        XCTAssertFalse(app.buttons["Send"].exists)
        XCTAssertTrue(app.buttons["Send"].waitForExistence(timeout: 60), "the reply finishes")
        XCTAssertGreaterThan(last.frame.height, firstHeight, "the streaming reply grows taller")

        let transcript = app.scrollViews["transcript"]
        let first = app.staticTexts["message-0"]
        var swipes = 0
        while !first.exists && swipes < 20 {
            transcript.swipeDown()
            swipes += 1
        }
        XCTAssertTrue(first.exists, "Question 0 shows after \(swipes) swipes")
        XCTAssertEqual(first.label, "Question 0")
    }

    func testStreamingReplyStaysInsideTheWindow() {
        let app = launchDemo()
        openThread(app, id: "demo-1")
        let last = app.otherElements["message-44"]
        XCTAssertTrue(last.waitForExistence(timeout: 10))
        let window = app.windows.firstMatch.frame
        let firstHeight = last.frame.height
        let deadline = Date().addingTimeInterval(60)
        while app.buttons["Stop"].exists, Date() < deadline {
            let frame = last.frame
            XCTAssertGreaterThanOrEqual(frame.minX, window.minX, "the reply starts inside the window")
            XCTAssertLessThanOrEqual(frame.maxX, window.maxX, "the reply ends inside the window")
            Thread.sleep(forTimeInterval: 0.5)
        }
        XCTAssertTrue(app.buttons["Send"].waitForExistence(timeout: 10), "the reply finishes")
        XCTAssertGreaterThan(last.frame.height, firstHeight, "the streaming reply grows taller")
        XCTAssertTrue(
            app.staticTexts["expect(response.status).toBe(200);"].waitForExistence(timeout: 10), "the code line shows")
    }

    private func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        let transcript = app.scrollViews["transcript"]
        var swipes = 0
        while !element.waitForExistence(timeout: 1), swipes < 20 {
            if swipes < 5 { transcript.swipeUp() } else { transcript.swipeDown() }
            swipes += 1
        }
        XCTAssertTrue(element.exists, "\(element) shows after \(swipes) swipes")
    }

    private func textContaining(_ app: XCUIApplication, _ part: String) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
    }

    func testMarkdownReplyDrawsBlocks() {
        let app = launchDemo()
        openThread(app, id: "demo-3")
        reveal(app, app.staticTexts["Fixed the contact form"])
        reveal(app, app.staticTexts["Update the endpoint"])
        let codeLine = #"return fetch("/api/contact", { method: "POST", body: form });"#
        reveal(app, textContaining(app, codeLine))
    }

    func testMarkdownLinksOpenOnlyWhenSafe() {
        let app = launchDemo()
        openThread(app, id: "demo-3")
        reveal(app, app.links["form docs"])
        XCTAssertFalse(app.links["unsafe link"].exists, "a javascript: link is not a link")
        reveal(app, textContaining(app, "unsafe link"))
        XCTAssertFalse(app.links["unsafe link"].exists, "a javascript: link is not a link")

        reveal(app, app.links["form docs"])
        app.links["form docs"].tap()
        XCTAssertTrue(
            XCUIApplication(bundleIdentifier: "com.apple.mobilesafari").wait(for: .runningForeground, timeout: 15))
    }

    func testWideTableScrollsSideways() {
        let app = launchDemo()
        openThread(app, id: "demo-3")
        let notes = app.staticTexts["Notes"]
        reveal(app, notes)
        let window = app.windows.firstMatch
        XCTAssertFalse(window.frame.contains(notes.frame), "the last table header starts off screen")
        var swipes = 0
        while !window.frame.contains(notes.frame), swipes < 3 {
            app.scrollViews["table"].swipeLeft()
            swipes += 1
        }
        XCTAssertTrue(window.frame.contains(notes.frame), "Notes is inside the window after \(swipes) swipes")
    }

    func testToolCallsFold() {
        let app = launchDemo()
        openThread(app, id: "demo-3")
        let group = app.element("tools-2")
        XCTAssertTrue(group.waitForExistence(timeout: 10))
        XCTAssertEqual(group.label, "3 tool calls")
        for text in ["Read src/form.ts", "Ran pnpm test", "Edited src/form.ts"] {
            XCTAssertFalse(app.staticTexts[text].exists, "\(text) is folded")
        }
        group.tap()
        for text in ["Read src/form.ts", "Ran pnpm test", "Edited src/form.ts"] {
            XCTAssertTrue(app.staticTexts[text].waitForExistence(timeout: 5), "\(text) shows")
        }
    }

    func testComposerSendsSteersQueuesAndStops() {
        let app = launchDemo()
        openThread(app, id: "demo-2")
        let field = app.textFields["composer-field"]

        field.tap()
        field.typeText("Hi")
        app.buttons["Send"].tap()
        XCTAssertTrue(app.staticTexts["Hi"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Stop"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Steer"].exists)
        XCTAssertTrue(app.buttons["Queue"].exists)
        XCTAssertFalse(app.buttons["Send"].exists)

        field.tap()
        field.typeText("Use X")
        app.buttons["Steer"].tap()
        XCTAssertTrue(app.staticTexts["Use X"].waitForExistence(timeout: 3), "a steer shows at once")

        field.tap()
        field.typeText("Then Y")
        app.buttons["Queue"].tap()
        XCTAssertFalse(
            app.staticTexts["Then Y"].waitForExistence(timeout: 2), "a queued message waits for the reply to end")
        XCTAssertTrue(
            app.staticTexts["Then Y"].waitForExistence(timeout: 60), "the queued message shows after the reply")
        XCTAssertTrue(app.buttons["Stop"].exists, "a new reply runs")

        app.buttons["Stop"].tap()
        XCTAssertTrue(app.buttons["Send"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Stop"].waitForNonExistence(timeout: 5))
    }

    private let proposal = "Switch the app to a dark theme when the system is dark."

    private func answerText(_ app: XCUIApplication, _ text: String) {
        let field = app.textFields["composer-field"]
        field.tap()
        field.typeText(text)
        app.buttons["Send"].tap()
    }

    private func outcome(_ app: XCUIApplication) -> XCUIElement {
        app.staticTexts["question-outcome-6"]
    }

    func testDemoApprovalIsReadAndAnswered() {
        var app = launchDemo()
        let row = app.buttons["thread-demo-2"]
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        XCTAssertTrue(row.label.contains("Needs you"))
        openThread(app, id: "demo-2")

        waitForLabel(app.staticTexts["card-subtask"], equals: "TASK-15 Dark mode", timeout: 10)
        waitForLabel(app.staticTexts["card-heading"], equals: "Approve the dark mode design", timeout: 10)
        XCTAssertEqual(app.buttons["card-option-0"].label, "Confirm")
        XCTAssertEqual(app.buttons["card-close"].label, "Cancel")
        XCTAssertTrue(app.buttons["Send"].exists)
        XCTAssertFalse(app.buttons["Steer"].exists)
        XCTAssertFalse(app.buttons["Queue"].exists)
        reveal(app, app.staticTexts["question-subtask-6"])
        XCTAssertEqual(app.staticTexts["question-subtask-6"].label, "TASK-15 Dark mode")
        XCTAssertEqual(app.staticTexts["question-waiting-6"].label, "Waiting for your answer")
        reveal(app, app.staticTexts[proposal])

        let design = app.buttons["section-6-1"]
        reveal(app, design)
        design.tap()
        reveal(app, app.staticTexts["End of the design."])

        app.buttons["card-option-0"].tap()
        answerText(app, "Ship it")
        XCTAssertTrue(app.staticTexts["card-heading"].waitForNonExistence(timeout: 10), "the card bar is gone")
        reveal(app, outcome(app))
        XCTAssertEqual(outcome(app).label, "Confirm")
        XCTAssertTrue(app.staticTexts["Ship it"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts[proposal].exists, "the answered question is folded")
        outcome(app).tap()
        reveal(app, app.staticTexts[proposal])

        app.goBack()
        let after = app.buttons["thread-demo-2"]
        XCTAssertTrue(after.waitForExistence(timeout: 10))
        XCTAssertFalse(after.label.contains("Needs you"))

        app.terminate()
        app = launchDemo()
        openThread(app, id: "demo-2")
        answerText(app, "Not yet")
        reveal(app, outcome(app))
        XCTAssertEqual(outcome(app).label, "Not answered")

        app.terminate()
        app = launchDemo()
        openThread(app, id: "demo-2")
        app.buttons["card-close"].tap()
        XCTAssertTrue(app.staticTexts["card-heading"].waitForNonExistence(timeout: 10), "the card bar is gone")
        reveal(app, outcome(app))
        XCTAssertEqual(outcome(app).label, "Cancel")
    }
}
