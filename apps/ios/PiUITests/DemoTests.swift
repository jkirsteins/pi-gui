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
        let last = app.staticTexts["message-44"]
        XCTAssertTrue(last.waitForExistence(timeout: 10))
        let before = last.label.count
        Thread.sleep(forTimeInterval: 2)
        XCTAssertGreaterThan(last.label.count, before, "the streaming text grows")
        XCTAssertTrue(app.buttons["Steer"].exists)
        XCTAssertTrue(app.buttons["Queue"].exists)
        XCTAssertTrue(app.buttons["Stop"].exists)
        XCTAssertFalse(app.buttons["Send"].exists)
        XCTAssertTrue(app.buttons["Send"].waitForExistence(timeout: 60), "the reply finishes")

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
}
