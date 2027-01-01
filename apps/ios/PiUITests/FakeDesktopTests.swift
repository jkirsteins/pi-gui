import XCTest

// Runs against the fake desktop that `ios.mjs test` starts (crates/pi-remote-node/examples/fake_desktop.rs).
@MainActor
final class FakeDesktopTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    private static let status = "Disk almost full: 8.0 GB free"

    func launchOnline(seams: Bool = true) throws -> XCUIApplication {
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_SEAMS"] = seams ? "1" : nil
        app.launchEnvironment["PI_TEST_LEGACY_PAIRING"] = try XCTUnwrap(
            ProcessInfo.processInfo.environment["PI_FAKE_DESKTOP_PAIRING"],
            "run this test with node apps/ios/scripts/ios.mjs test")
        forgetPairingAfterTest()
        app.launch()
        app.waitForStatus(Self.status, timeout: 20)
        return app
    }

    func testTheSubtitleShowsTheMark() throws {
        let app = try launchOnline()
        for (id, title, mark) in [
            ("running", "Running thread", "Running"), ("waiting", "Waiting thread", "Needs you"),
        ] {
            app.element("thread-\(id)").tap()
            let bar = app.navigationBars[title]
            XCTAssertTrue(bar.waitForExistence(timeout: 10), "\(title) opens")
            XCTAssertTrue(bar.staticTexts[mark].waitForExistence(timeout: 10), "the subtitle is \(mark)")
            app.tapBack()
        }
    }

    private func assertSubtitle(_ app: XCUIApplication, thread id: String, title: String, _ mark: String) {
        app.element("thread-\(id)-title").tap()
        let bar = app.navigationBars[title]
        XCTAssertTrue(bar.waitForExistence(timeout: 10), "\(title) opens")
        XCTAssertTrue(bar.staticTexts[mark].waitForExistence(timeout: 10), "the subtitle is \(mark)")
        app.tapBack()
    }

    private func waitForMark(_ app: XCUIApplication, _ id: String, _ label: String) {
        waitForLabel(app.element("thread-\(id)-mark"), equals: label, timeout: 10)
    }

    // A drag to the right that starts on the row, `distance` points long.
    private func drag(_ row: XCUIElement, right distance: CGFloat) {
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
            .withOffset(CGVector(dx: 10, dy: 0))
        start.press(
            forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: distance, dy: 0)),
            withVelocity: .slow, thenHoldForDuration: 0.1)
    }

    // A row with no leading action has nothing to take the gesture, so the swipe may open the thread.
    private func swipeRightWithNoAction(_ app: XCUIApplication, _ id: String, title: String) {
        app.element("thread-\(id)").swipeRight()
        XCTAssertFalse(app.buttons["pause-\(id)"].waitForExistence(timeout: 2), "\(title) has no action")
        if app.navigationBars[title].exists { app.tapBack() }
        XCTAssertTrue(app.element("thread-\(id)").waitForExistence(timeout: 10), "the list shows")
    }

    func testARowPausesAndResumes() throws {
        let app = try launchOnline()
        let row = app.element("thread-running")
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        drag(row, right: row.frame.width - 20)
        waitForMark(app, "running", "Paused")
        XCTAssertTrue(app.navigationBars["Threads"].exists, "the thread list still shows")
        assertSubtitle(app, thread: "running", title: "Running thread", "Paused")

        drag(row, right: 100)
        let resume = app.buttons["pause-running"]
        XCTAssertTrue(resume.waitForExistence(timeout: 5), "the button shows")
        XCTAssertEqual(resume.label, "Resume")
        resume.tap()
        waitForMark(app, "running", "Running")

        app.element("thread-running-title").press(forDuration: 1)
        let pause = app.buttons["pause-menu-running"]
        XCTAssertTrue(pause.waitForExistence(timeout: 5), "the menu shows")
        XCTAssertEqual(pause.label, "Pause")
        pause.tap()
        waitForMark(app, "running", "Paused")

        swipeRightWithNoAction(app, "idle-1", title: "Thread 1")
        app.element("thread-idle-1-title").swipeLeft()
        XCTAssertTrue(app.buttons["archive-idle-1"].waitForExistence(timeout: 5), "Archive stays")
    }

    func testAHeavyTaskShowsItsDiskSizeUnderTheTitle() throws {
        let app = try launchOnline()
        let title = app.element("thread-idle-4-title")
        var swipes = 0
        while !title.exists, swipes < 6 {
            app.swipeUp()
            swipes += 1
        }
        XCTAssertTrue(title.waitForExistence(timeout: 10), "the row shows")
        let line = app.element("thread-idle-4-disk-size")
        XCTAssertTrue(line.waitForExistence(timeout: 10), "the size shows")
        XCTAssertEqual(line.label, "38 GB on disk")
        XCTAssertGreaterThanOrEqual(line.frame.minY, title.frame.maxY)
        XCTAssertTrue(app.element("thread-idle-5-title").exists)
        XCTAssertFalse(app.element("thread-idle-5-disk-size").exists)
    }

    func testTheArchiveTabListsArchivedTasksWithTheirReports() throws {
        let app = try launchOnline()
        let tab = app.tabBars.buttons["Archive"]
        XCTAssertTrue(tab.waitForExistence(timeout: 10), "the Archive tab shows")
        tab.tap()

        let summary = app.element("archive-row-archived-1-summary")
        XCTAssertTrue(summary.waitForExistence(timeout: 10), "the archived task shows")
        XCTAssertTrue(summary.label.hasPrefix("11 h 48 min - 38 GB - "), summary.label)
        XCTAssertTrue(app.staticTexts["project - TASK-20: New look"].exists, "the epic shows")
        // A thread without a report shows its date alone.
        let plain = app.element("archive-row-archived-2-summary")
        XCTAssertTrue(plain.exists)
        XCTAssertFalse(plain.label.contains(" - "), plain.label)

        app.element("archive-row-archived-1").tap()
        XCTAssertTrue(
            app.staticTexts["Task closed after 11 h 48 min."].waitForExistence(timeout: 10), "the report shows")
        XCTAssertTrue(app.staticTexts["Disk space freed: 38 GB"].exists)
        XCTAssertEqual(app.element("archive-cleanup").label, "Deleted three simulators.")
        app.tapBack()

        app.element("archive-row-archived-2").tap()
        XCTAssertTrue(app.element("archive-no-report").waitForExistence(timeout: 10), "no report is said")
        XCTAssertFalse(app.element("archive-cleanup").exists)
    }

    func testPausingAndDiskPausedThreadsShowTheirMarks() throws {
        let app = try launchOnline()
        waitForMark(app, "idle-2", "Pausing")
        waitForMark(app, "idle-3", "Paused, disk almost full")
        assertSubtitle(app, thread: "idle-2", title: "Thread 2", "Pausing")
        assertSubtitle(app, thread: "idle-3", title: "Thread 3", "Paused, disk almost full")

        swipeRightWithNoAction(app, "idle-2", title: "Thread 2")
        drag(app.element("thread-idle-3"), right: 100)
        let button = app.buttons["pause-idle-3"]
        XCTAssertTrue(button.waitForExistence(timeout: 5), "the button shows")
        XCTAssertEqual(button.label, "Resume anyway")
    }

    func testTheLargeTitleShrinksOnScroll() throws {
        let app = try launchOnline(seams: false)
        let bar = app.navigationBars["Threads"]
        // The system wraps the status in a second element labelled "Threads", so the title is the first match.
        let title = bar.staticTexts["Threads"].firstMatch
        let statuses = NSPredicate(format: "label == %@", Self.status)
        let details = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Running threads were stopped.'"))
        let large = title.frame.height
        XCTAssertGreaterThan(large, 30, "the title starts large")
        XCTAssertEqual(app.staticTexts.matching(statuses).count, 1, "large: the status shows once")
        XCTAssertEqual(details.count, 1, "large: the detail shows once")
        XCTAssertEqual(
            app.staticTexts["banner-detail"].label,
            "Running threads were stopped. Nothing new starts until 12 GB is free. Free up space on your Mac.",
            "large: the whole detail shows")
        let status = app.staticTexts["banner-title"].frame
        let detail = app.staticTexts["banner-detail"].frame
        print("TXT rest", title.frame, status, detail)
        XCTAssertGreaterThanOrEqual(detail.minY, status.maxY, "the detail is below the status")
        XCTAssertLessThan(detail.minY - status.maxY, 16, "the detail is directly below the status")
        XCTAssertGreaterThan(detail.height, status.height * 2, "the detail wraps")
        app.swipeUp()
        XCTAssertTrue(title.exists, "the title stays in the bar")
        XCTAssertLessThan(title.frame.height, large * 0.7, "the title shrinks")
        print("TXT small", app.staticTexts.matching(statuses).allElementsBoundByIndex.map(\.frame), details.count)
        XCTAssertEqual(bar.staticTexts.matching(statuses).count, 1, "small: the status is in the bar")
        XCTAssertEqual(app.staticTexts.matching(statuses).count, 1, "small: the status shows once")
        XCTAssertEqual(details.count, 0, "small: no detail")
    }

    func testASentMessageShowsInTheThread() throws {
        let app = try launchOnline()
        app.element("thread-idle-1").tap()
        let field = app.element("composer-field")
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        let last = app.element("message-5")
        XCTAssertTrue(last.waitForExistence(timeout: 10))
        let message = app.element("message-6")
        XCTAssertFalse(message.exists)
        field.tap()
        field.typeText("from my phone")
        app.buttons["send"].tap()
        XCTAssertTrue(message.waitForExistence(timeout: 10), "the message shows")
        XCTAssertTrue(message.staticTexts["from my phone"].exists)
        XCTAssertGreaterThanOrEqual(message.frame.minY, last.frame.maxY, "it is the last message")
        XCTAssertLessThanOrEqual(message.frame.maxY, app.element("composer").frame.minY, "it is above the composer")
        let left = try XCTUnwrap(field.value as? String, "the composer's text is readable")
        XCTAssertTrue(left.isEmpty || left == field.placeholderValue, "the composer is empty, not \"\(left)\"")
    }

    func testTheNextMessageIsSentWhileOneIsPending() throws {
        let app = try launchOnline()
        app.element("thread-idle-1").tap()
        let field = app.element("composer-field")
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        XCTAssertTrue(app.element("message-5").waitForExistence(timeout: 10))

        // The fake desktop answers this only after the next message arrived.
        send("hold for the next", app)
        send("next", app)
        let next = app.staticTexts.matching(NSPredicate(format: "label == %@", "next"))
        XCTAssertTrue(next.firstMatch.waitForExistence(timeout: 10), "the next message shows")
        assertComposer(field, holds: "")

        let second = app.element("message-7")
        XCTAssertTrue(second.waitForExistence(timeout: 30), "both are in the transcript")
        XCTAssertTrue(app.element("message-6").staticTexts["hold for the next"].exists)
        XCTAssertTrue(second.staticTexts["next"].exists)
        XCTAssertTrue(app.staticTexts["waiting-label"].waitForNonExistence(timeout: 10), "no row says Sending")
        XCTAssertEqual(next.count, 1)
        XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label == %@", "hold for the next")).count, 1)
    }

    func testSentAndFailedMessagesShowInTheTranscript() throws {
        let app = try launchOnline()
        app.element("thread-idle-1").tap()
        let field = app.element("composer-field")
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        XCTAssertTrue(app.element("message-5").waitForExistence(timeout: 10))
        let failed = app.element("failed-message")

        send("hold me", app)
        let label = app.staticTexts["waiting-label"]
        XCTAssertTrue(label.waitForExistence(timeout: 2), "the held message shows before its answer")
        XCTAssertEqual(label.label, "Sending")
        XCTAssertTrue(app.element("message-6").waitForExistence(timeout: 10))
        XCTAssertTrue(label.waitForNonExistence(timeout: 10), "the mark is gone")
        XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label == %@", "hold me")).count, 1)

        send("refuse me", app)
        XCTAssertTrue(failed.waitForExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts["failed-label"].label, "Failed to send")
        XCTAssertEqual(app.staticTexts["failed-reason"].label, "No API key")
        assertComposer(field, holds: "")
        app.buttons["failed-retry"].tap()
        XCTAssertTrue(app.element("message-7").waitForExistence(timeout: 10))
        XCTAssertTrue(failed.waitForNonExistence(timeout: 10))
        XCTAssertTrue(label.waitForNonExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label == %@", "refuse me")).count, 1)

        send("change me", app)
        XCTAssertTrue(failed.waitForExistence(timeout: 10))
        app.buttons["failed-edit"].tap()
        XCTAssertTrue(failed.waitForNonExistence(timeout: 10), "the row is gone")
        assertComposer(field, holds: "change me")
    }

    private func send(_ text: String, _ app: XCUIApplication) {
        let field = app.element("composer-field")
        field.tap()
        field.typeText(text)
        app.buttons["send"].tap()
    }

    private func assertComposer(_ field: XCUIElement, holds text: String) {
        let value = field.value as? String ?? ""
        XCTAssertEqual(value == field.placeholderValue ? "" : value, text, "the composer's text")
    }
}

extension FakeDesktopTests {
    func testTheProjectMenuPicksAProjectAndOpensNewProject() throws {
        let app = try launchOnline()
        app.tabBars.buttons["New thread"].tap()
        let row = app.element("new-thread-project")
        XCTAssertTrue(row.waitForExistence(timeout: 10), "the project row shows")
        assertRow(row, "Project")
        let sheet = app.scrollViews.containing(.any, identifier: "new-thread-project").firstMatch
        XCTAssertTrue(sheet.exists, "the sheet's content is a scroll view")
        for name in ["Alpha", "Beta", "Gamma", "Delta"] {
            XCTAssertFalse(sheet.buttons[name].exists || sheet.staticTexts[name].exists, name)
        }
        // The icons of Beta and Delta arrive after the sheet opens, and nothing in the sheet shows them.
        Thread.sleep(forTimeInterval: 2)
        row.tap()
        let gamma = app.buttons["Gamma"]
        XCTAssertTrue(gamma.waitForExistence(timeout: 10), "the menu shows")
        XCTAssertTrue(row.images["folder"].exists)
        XCTAssertTrue(row.images["chevron.up.chevron.down"].exists)
        assertMenu(
            app, ["Recent", "Project", "Beta", "Gamma", "Other projects", "Alpha", "Delta", "New project..."],
            chosen: "Project")
        for (name, folder) in [("Beta", false), ("Delta", false), ("Alpha", true), ("Gamma", true)] {
            XCTAssertEqual(app.buttons[name].images["folder"].exists, folder, name)
        }
        app.buttons["New project..."].tap()
        XCTAssertTrue(app.navigationBars["New project"].waitForExistence(timeout: 10), "the form opens")
        XCTAssertTrue(
            app.element("new-project-folder-/projects").waitForExistence(timeout: 10), "the locations show")
        app.buttons["new-project-back"].tap()
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.tap()
        gamma.tap()
        waitForValue(row, "Gamma")
        assertRow(row, "Gamma")
        let field = app.element("new-thread-field")
        field.tap()
        field.typeText("Build it")
        app.buttons["new-thread-send"].tap()
        XCTAssertTrue(app.element("new-thread-pending").waitForExistence(timeout: 4), "the start is pending")
        XCTAssertFalse(row.isEnabled, "the project stays while the start is pending")
        XCTAssertTrue(
            app.navigationBars["Started in gamma"].waitForExistence(timeout: 10), "the thread opens in Gamma")
    }

    func testTheProjectMenuIsOnePlainListWithThreeProjects() throws {
        let app = try launchOnline()
        for id in ["project", "gamma"] {
            app.element("project-menu-\(id)").tap()
            app.buttons["Remove"].firstMatch.tap()
            let title = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Remove'")).firstMatch
            XCTAssertTrue(title.waitForExistence(timeout: 10), "the question shows")
            app.buttons["Remove"].firstMatch.tap()
            XCTAssertTrue(app.element("project-menu-\(id)").waitForNonExistence(timeout: 10), "\(id) is gone")
        }
        app.tabBars.buttons["New thread"].tap()
        let row = app.element("new-thread-project")
        XCTAssertTrue(row.waitForExistence(timeout: 10), "the project row shows")
        assertRow(row, "Beta")
        XCTAssertTrue(row.images["folder"].waitForNonExistence(timeout: 10), "the row shows Beta's icon")
        row.tap()
        XCTAssertTrue(app.buttons["New project..."].waitForExistence(timeout: 10), "the menu shows")
        assertMenu(app, ["Beta", "Alpha", "Delta", "New project..."], chosen: "Beta")
    }

    /// The menu's cells and titles from top to bottom are `labels`, and only `chosen` is selected.
    private func assertMenu(_ app: XCUIApplication, _ labels: [String], chosen: String) {
        let menu = app.collectionViews.containing(.button, identifier: "new-thread-new-project").firstMatch
        let entries = menu.buttons.allElementsBoundByIndex + menu.staticTexts.allElementsBoundByIndex
        let sorted = entries.map { ($0.frame.minY, $0.label, $0.isSelected) }.sorted { $0.0 < $1.0 }
        XCTAssertEqual(sorted.map(\.1), labels)
        XCTAssertEqual(sorted.filter(\.2).map(\.1), [chosen])
    }

    private func assertRow(_ row: XCUIElement, _ name: String) {
        XCTAssertEqual(row.value as? String, name)
        XCTAssertEqual(row.staticTexts.allElementsBoundByIndex.map(\.label), [name], "the visible name")
    }

    private func waitForValue(_ element: XCUIElement, _ value: String) {
        let end = Date().addingTimeInterval(10)
        while Date() < end, element.value as? String != value { Thread.sleep(forTimeInterval: 0.25) }
        XCTAssertEqual(element.value as? String, value)
    }

    func testAReadOnlyThreadShowsItsModelAndEffort() throws {
        let app = try launchOnline()
        app.element("thread-idle-1-title").tap()
        let pill = app.element("pill-worker")
        XCTAssertTrue(pill.waitForExistence(timeout: 10), "the worker has a pill")
        pill.tap()
        let notice = app.staticTexts["read-only-notice"]
        XCTAssertTrue(notice.waitForExistence(timeout: 10), "the worker is read-only")
        let model = app.staticTexts["composer-model"]
        XCTAssertTrue(model.waitForExistence(timeout: 5), "the model shows")
        XCTAssertEqual(model.label, "anthropic:claude-opus-5-6")
        XCTAssertEqual(app.staticTexts["composer-thinking"].label, "high")
        XCTAssertFalse(app.buttons["composer-model"].exists, "the model is no menu")
        XCTAssertFalse(app.buttons["composer-thinking"].exists, "the effort is no menu")
        app.element("pill-plain-worker").tap()
        XCTAssertTrue(model.waitForNonExistence(timeout: 10), "no model chip")
        XCTAssertFalse(app.element("composer-model").exists)
        XCTAssertFalse(app.element("composer-thinking").exists, "no effort chip")
        let below = app.staticTexts.allElementsBoundByIndex.filter { $0.frame.minY >= notice.frame.maxY }
        XCTAssertEqual(below.map(\.label).filter { $0 != "Chat with Lead" }, [], "no placeholder")

        app.buttons["chat-with-lead"].tap()
        XCTAssertTrue(app.buttons["composer-model"].waitForExistence(timeout: 10), "the lead's model is a menu")
        XCTAssertTrue(app.buttons["composer-thinking"].exists, "the lead's effort is a menu")
    }
}
