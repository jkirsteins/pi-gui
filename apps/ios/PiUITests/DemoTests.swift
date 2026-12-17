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
        let row = app.element("thread-\(id)-title")
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.tap()
        XCTAssertTrue(app.textFields["composer-field"].waitForExistence(timeout: 10))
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

    func testComposerSendsSteersQueuesAndStops() throws {
        try XCTSkipIf(true, "Flaky: depends on demo stream timing, TASK-360.36")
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
        let mark = app.element("thread-demo-2-mark")
        XCTAssertTrue(mark.waitForExistence(timeout: 10))
        XCTAssertEqual(mark.label, "Needs you")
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

        app.tapBack()
        XCTAssertTrue(app.element("thread-demo-2-title").waitForExistence(timeout: 10))
        XCTAssertTrue(app.element("thread-demo-2-mark").waitForNonExistence(timeout: 10), "no longer needs you")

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

private struct ExpectedRow {
    let id: String
    let title: String
    let mark: String?
    let task: String?
    let stage: String?
}

extension DemoTests {
    func testThreadListMirrorsTheSidebar() throws {
        try XCTSkipIf(true, "Flaky: row mark can vanish mid-test under load, TASK-360.37")
        let app = launchDemo()
        waitForLabel(app.staticTexts["banner-title"], equals: "Demo", timeout: 10)
        let bar = app.navigationBars.firstMatch
        XCTAssertGreaterThanOrEqual(app.staticTexts["banner-title"].frame.minY, bar.frame.maxY - 1, "below the bar")

        let piGui = app.element("project-demo-pi-gui")
        let website = app.element("project-demo-website")
        for header in [piGui, website] { XCTAssertTrue(header.waitForExistence(timeout: 10)) }
        XCTAssertEqual(piGui.label, "pi-gui")
        XCTAssertEqual(website.label, "website")

        func part(_ id: String, _ name: String) -> XCUIElement { app.element("thread-\(id)-\(name)") }
        let rows = [
            ExpectedRow(id: "demo-1", title: "Add an offline banner", mark: "Running", task: "TASK-12", stage: "Build"),
            ExpectedRow(
                id: "demo-2", title: "Approve the dark mode design", mark: "Needs you", task: "TASK-15",
                stage: "Design"),
            ExpectedRow(id: "demo-3", title: "Fix the contact form", mark: nil, task: nil, stage: "Review"),
            ExpectedRow(id: "demo-4", title: "Update dependencies", mark: "Failed", task: nil, stage: nil),
        ]
        for row in rows {
            let title = part(row.id, "title")
            XCTAssertTrue(title.waitForExistence(timeout: 10), row.title)
            XCTAssertEqual(title.label, row.title)
            for (name, want) in [("mark", row.mark), ("task", row.task), ("stage", row.stage)] {
                let element = part(row.id, name)
                if let want {
                    XCTAssertTrue(element.exists, "\(row.title) has \(name)")
                    XCTAssertEqual(element.label, want, "\(row.title) \(name)")
                } else {
                    XCTAssertFalse(element.exists, "\(row.title) has no \(name)")
                }
            }
            if row.mark != nil { XCTAssertLessThan(part(row.id, "mark").frame.maxX, title.frame.minX + 1) }
            if row.stage != nil {
                let stage = part(row.id, "stage").frame
                let right = stage.minX >= title.frame.maxX - 1
                let below = stage.minY >= title.frame.maxY - 1
                XCTAssertTrue(right || below, "\(row.title): the badge is right of the title or below it")
            }
        }
        let frames = rows.map { app.element("thread-\($0.id)").frame }
        XCTAssertLessThan(piGui.frame.maxY, frames[0].minY + 1)
        XCTAssertLessThan(frames[0].maxY, frames[1].minY + 1, "offline above dark mode")
        XCTAssertGreaterThan(website.frame.minY, frames[1].maxY - 1, "website below both pi-gui rows")
        XCTAssertLessThan(website.frame.maxY, frames[2].minY + 1)
        XCTAssertLessThan(frames[2].maxY, frames[3].minY + 1, "form above dependencies")

        app.element("thread-demo-3").tap()
        XCTAssertTrue(app.textFields["composer-field"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.navigationBars["Fix the contact form"].exists)
    }

    func testBackReturnsToTheThreadList() {
        let app = launchDemo()
        for id in ["demo-2", "demo-1"] {
            openThread(app, id: id)
            app.tapBack()
            XCTAssertTrue(app.element("thread-\(id)").waitForExistence(timeout: 10), "the list shows \(id)")
        }
    }

    func testTaskPillsAndReadOnlyWorker() {
        let app = launchDemo()
        XCTAssertTrue(app.element("thread-demo-5-title").waitForExistence(timeout: 10))
        XCTAssertFalse(app.element("thread-demo-6").exists, "no row for the designer")
        XCTAssertFalse(app.element("thread-demo-7").exists, "no row for the implementer")
        openThread(app, id: "demo-5")

        let lead = app.element("pill-demo-5")
        let designer = app.element("pill-demo-6")
        let implementer = app.element("pill-demo-7")
        for pill in [lead, designer, implementer] {
            XCTAssertTrue(pill.waitForExistence(timeout: 10))
        }
        XCTAssertEqual(lead.label, "Lead")
        XCTAssertEqual(designer.label, "Designer")
        XCTAssertEqual(implementer.label, "Implementer")
        XCTAssertLessThan(lead.frame.minX, designer.frame.minX)
        XCTAssertLessThan(designer.frame.minX, implementer.frame.minX)
        let field = app.textFields["composer-field"]
        XCTAssertLessThanOrEqual(lead.frame.maxY, field.frame.minY, "the pills sit above the composer field")
        XCTAssertTrue(lead.isSelected)
        XCTAssertFalse(designer.isSelected)
        XCTAssertFalse(implementer.isSelected)

        implementer.tap()
        let notice = app.element("read-only-notice")
        XCTAssertTrue(notice.waitForExistence(timeout: 10))
        XCTAssertEqual(
            notice.label, "Subagents are read-only. The Lead Agent coordinates with them as necessary.")
        XCTAssertTrue(app.buttons["Chat with Lead"].exists)
        XCTAssertFalse(app.textFields["composer-field"].exists)
        XCTAssertTrue(implementer.isSelected)
        XCTAssertFalse(lead.isSelected)
        XCTAssertFalse(designer.isSelected)

        app.buttons["Chat with Lead"].tap()
        XCTAssertTrue(app.textFields["composer-field"].waitForExistence(timeout: 10))
        XCTAssertFalse(notice.exists)
        XCTAssertTrue(lead.isSelected)
        XCTAssertFalse(implementer.isSelected)
        XCTAssertFalse(designer.isSelected)
    }
}
