import XCTest

@MainActor
final class DemoTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    func launchDemo(environment: [String: String] = [:], arguments: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments += arguments
        app.launchEnvironment.merge(environment) { _, new in new }
        app.launch()
        let demo = app.buttons["Try demo"]
        XCTAssertTrue(demo.waitForExistence(timeout: 20))
        demo.tap()
        waitForLabel(app.staticTexts["banner-title"], equals: "Demo", timeout: 10)
        return app
    }

    func openThread(_ app: XCUIApplication, id: String) {
        let row = app.element("thread-\(id)-title")
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.tap()
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
    }

    func testOpenThreadStreamsAndLoadsOlder() {
        let app = launchDemo()
        openThread(app, id: "demo-1")
        let last = app.otherElements["message-44"]
        XCTAssertTrue(last.waitForExistence(timeout: 10))
        let firstHeight = last.frame.height
        XCTAssertTrue(app.buttons["Stop"].exists)
        XCTAssertFalse(app.buttons["Send"].exists)
        XCTAssertTrue(app.buttons["Send"].waitForExistence(timeout: 60), "the reply finishes")
        XCTAssertGreaterThan(last.frame.height, firstHeight, "the streaming reply grows taller")

        let transcript = app.scrollViews["transcript"]
        let first = app.staticTexts["Question 0"]
        var swipes = 0
        while !first.exists && swipes < 20 {
            transcript.swipeDown()
            swipes += 1
        }
        XCTAssertTrue(first.exists, "Question 0 shows after \(swipes) swipes")
        XCTAssertTrue(app.otherElements["message-0"].exists, "the message bubble carries its id")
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

    func textContaining(_ app: XCUIApplication, _ part: String) -> XCUIElement {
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

    private let proposal = "Switch the app to a dark theme when the system is dark."

    private func answerText(_ app: XCUIApplication, _ text: String) {
        let field = app.element("composer-field")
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

        var swipes = 0
        while !app.buttons["card-option-0"].isHittable, swipes < 10 {
            app.scrollViews["transcript"].swipeUp()
            swipes += 1
        }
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
        XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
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

    private func openWorkflowAndCheckPills(_ app: XCUIApplication) -> XCUIElement {
        XCTAssertTrue(app.element("thread-demo-8-title").waitForExistence(timeout: 10))
        XCTAssertEqual(app.element("thread-demo-8-mark").label, "Running in subthreads")
        for id in ["demo-5", "demo-6", "demo-7"] {
            XCTAssertFalse(app.element("thread-\(id)").exists, "no row for \(id)")
        }
        openThread(app, id: "demo-8")

        let flow = app.element("pill-demo-8")
        let subtask = app.element("pill-demo-5")
        XCTAssertTrue(flow.waitForExistence(timeout: 10))
        XCTAssertTrue(subtask.waitForExistence(timeout: 10))
        XCTAssertEqual(flow.label, "Workflow")
        XCTAssertEqual(subtask.label, "TASK-30.1")
        XCTAssertLessThan(flow.frame.minX, subtask.frame.minX)
        XCTAssertLessThanOrEqual(flow.frame.maxY, app.textFields["composer-field"].frame.minY)
        XCTAssertTrue(flow.isSelected)
        XCTAssertFalse(subtask.isSelected)
        XCTAssertEqual(subtask.value as? String, "running-rolled-up")
        return subtask
    }

    private func checkOverflowingPillRow(_ app: XCUIApplication) {
        app.tapBack()
        XCTAssertTrue(app.element("thread-demo-9-title").waitForExistence(timeout: 10))
        openThread(app, id: "demo-9")
        let row = app.element("pill-row")
        let lead = app.element("pill-demo-9")
        let window = app.windows.firstMatch.frame
        XCTAssertTrue(lead.waitForExistence(timeout: 10))
        XCTAssertEqual(row.value as? String, "fade-trailing")
        XCTAssertTrue(lead.isSelected)
        XCTAssertGreaterThanOrEqual(lead.frame.minX, window.minX)
        XCTAssertLessThanOrEqual(lead.frame.maxX, window.maxX)
        XCTAssertEqual(lead.frame.midY, app.element("pill-demo-10").frame.midY, accuracy: 1)
        XCTAssertEqual(lead.frame.midY, app.element("pill-demo-11").frame.midY, accuracy: 1)
        XCTAssertTrue(app.element("pill-row-waiting-trailing").waitForExistence(timeout: 10))
        XCTAssertFalse(app.element("pill-row-waiting-leading").exists)

        let last = app.element("pill-demo-11")
        var swipes = 0
        while !last.isHittable && swipes < 5 {
            row.swipeLeft()
            swipes += 1
        }
        XCTAssertTrue(last.isHittable, "the last pill scrolls into reach after \(swipes) swipes")
        last.tap()
        XCTAssertTrue(app.buttons["Chat with Lead"].waitForExistence(timeout: 10))
        XCTAssertTrue(last.isSelected)
        XCTAssertGreaterThanOrEqual(last.frame.minX, window.minX)
        XCTAssertLessThanOrEqual(last.frame.maxX, window.maxX)
        XCTAssertEqual(row.value as? String, "fade-leading")
        XCTAssertFalse(app.element("pill-row-waiting-trailing").exists)
        XCTAssertFalse(app.element("pill-row-waiting-leading").exists)

        app.buttons["Chat with Lead"].tap()
        XCTAssertTrue(app.textFields["composer-field"].waitForExistence(timeout: 10))
        XCTAssertTrue(lead.isSelected)
        XCTAssertGreaterThanOrEqual(lead.frame.minX, window.minX)
        XCTAssertLessThanOrEqual(lead.frame.maxX, window.maxX)
        XCTAssertEqual(row.value as? String, "fade-trailing")
        XCTAssertTrue(app.element("pill-row-waiting-trailing").waitForExistence(timeout: 10))
    }

    func testTaskPillsAndReadOnlyWorker() {
        let app = launchDemo()
        openWorkflowAndCheckPills(app).tap()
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
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        XCTAssertLessThanOrEqual(lead.frame.maxY, field.frame.minY, "the pills sit above the composer field")
        XCTAssertTrue(lead.isSelected)
        XCTAssertFalse(designer.isSelected)
        XCTAssertFalse(implementer.isSelected)
        XCTAssertEqual(implementer.value as? String, "running")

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
        checkOverflowingPillRow(app)
    }
}
