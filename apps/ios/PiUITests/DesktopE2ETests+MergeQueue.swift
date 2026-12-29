import XCTest

struct QueueIds {
    let lead: String
    let waiting: String?
    let failing: String
}

extension DesktopE2ETests {
    private func idOfThread(_ app: XCUIApplication, containing title: String) -> String? {
        let deadline = Date().addingTimeInterval(180)
        var swipes = 0
        while Date() < deadline {
            let match = app.descendants(matching: .any).matching(
                NSPredicate(format: "identifier ENDSWITH '-title' AND label CONTAINS %@", title)
            ).firstMatch
            if match.exists {
                return String(match.identifier.dropFirst("thread-".count).dropLast("-title".count))
            }
            swipes += 1
            if swipes % 2 == 0 { app.swipeUp() } else if swipes % 5 == 0 { app.swipeDown() }
            Thread.sleep(forTimeInterval: 0.5)
        }
        return nil
    }

    private func reveal(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        let element = app.element(id)
        var swipes = 0
        while !element.exists, swipes < 6 {
            app.swipeUp()
            swipes += 1
        }
        swipes = 0
        while !element.exists, swipes < 12 {
            app.swipeDown()
            swipes += 1
        }
        return element
    }

    // The Merge queue rows are the first rows of the list. In a scrolled list they lie under the
    // test seam button, which then takes the tap.
    private func scrollToTop(_ app: XCUIApplication) {
        for _ in 0..<3 { app.swipeDown() }
    }

    private func pair(_ app: XCUIApplication) {
        let payload = ProcessInfo.processInfo.environment["PI_E2E_PAYLOAD"] ?? ""
        XCTAssertFalse(payload.isEmpty, "PI_E2E_PAYLOAD is missing")
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 30)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()
        app.waitForStatus("Online", timeout: 180)
    }

    func testShowsMergeQueueLeavesAndResumes() throws {
        let app = XCUIApplication()
        pair(app)
        let section = app.element("merge-queue")
        XCTAssertTrue(section.waitForExistence(timeout: 180))
        let toggle = openQueueRow(app)
        let lanes = [
            "acme/widgets:jk": "acme/widgets into jk",
            "acme/tools:jk": "acme/tools into jk",
            "acme/old:jk": "acme/old into jk",
        ]
        for (id, label) in lanes {
            let lane = app.element("merge-lane-\(id)")
            XCTAssertTrue(lane.waitForExistence(timeout: 180), id)
            XCTAssertEqual(lane.label, label)
        }
        XCTAssertEqual(toggle.value as? String, "expanded")
        let firstHeader = app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier BEGINSWITH 'project-fold-'")
        ).firstMatch
        if firstHeader.exists { XCTAssertLessThan(section.frame.minY, firstHeader.frame.minY) }
        XCTAssertEqual(app.element("merge-lane-acme/widgets:jk").value as? String, "Active")
        XCTAssertTrue(app.element("merge-lane-acme/old:jk").staticTexts["Paused after 3 ejects in a row"].exists)
        XCTAssertTrue(app.buttons["merge-lane-acme/old:jk-resume"].exists)

        guard let idA = idOfThread(app, containing: "Task A"), let idB = idOfThread(app, containing: "Task B"),
            let idD = idOfThread(app, containing: "Task D"), let alpha = idOfThread(app, containing: "Alpha")
        else { return XCTFail("the threads show") }
        let rowA = app.element("merge-row-\(idA)")
        let rowB = app.element("merge-row-\(idB)")
        XCTAssertTrue(rowA.label.contains("Task A") && rowA.label.contains("Updating the branch"))
        XCTAssertTrue(rowB.label.contains("Waiting for its turn"))
        XCTAssertLessThan(rowA.frame.minY, rowB.frame.minY)
        XCTAssertTrue(app.element("merge-row-\(idD)").label.contains("Fixing CI"))

        checkLines(app, ids: QueueIds(lead: idA, waiting: idB, failing: idD), alpha: alpha)

        scrollToTop(app)
        app.element("merge-row-\(idB)").tap()
        let status = app.element("merge-queue-status")
        XCTAssertTrue(status.waitForExistence(timeout: 30))
        XCTAssertTrue(status.staticTexts["acme/widgets into jk"].exists)
        XCTAssertTrue(status.staticTexts["Approved for merge - 2 of 2 in queue"].exists)
        XCTAssertFalse(status.staticTexts["Head"].exists)
        XCTAssertLessThan(status.frame.maxY, app.element("composer-field").frame.minY)
        app.buttons["merge-queue-leave"].tap()
        XCTAssertTrue(status.waitForNonExistence(timeout: 30))
        app.tapBack()
        XCTAssertTrue(app.element("merge-row-\(idB)").waitForNonExistence(timeout: 30))
        XCTAssertTrue(app.element("thread-\(idB)-merge-status").waitForNonExistence(timeout: 30))
        checkLines(app, ids: QueueIds(lead: idA, waiting: nil, failing: idD), alpha: alpha)
        resumeAndCloseQueueRow(app)
    }

    // The closed row shows the summary and no lane. A tap opens it.
    private func openQueueRow(_ app: XCUIApplication) -> XCUIElement {
        let toggle = app.element("merge-queue-toggle")
        waitForLabel(toggle, equals: "Merge queue, Lane paused, 1 merging, 1 waiting, 1 fixing", timeout: 180)
        XCTAssertEqual(toggle.value as? String, "collapsed")
        XCTAssertFalse(app.element("merge-lane-acme/widgets:jk").exists, "the closed row shows no lane")
        checkChips(app, ["paused": "1", "merging": "1", "waiting": "1", "fixing": "1"])
        toggle.tap()
        return toggle
    }

    // One chip per count that is not zero, in the order paused, merging, waiting, fixing, on one
    // line right of the title's start and inside the window. No text of the old summary shows.
    // The row's button takes the identifiers of its parts too, so a chip is found by its type.
    private func checkChips(_ app: XCUIApplication, _ expected: [String: String]) {
        var last = app.element("merge-queue-toggle").frame.minX
        for name in ["paused", "merging", "waiting", "fixing"] {
            let chip = app.otherElements["merge-queue-chip-\(name)"]
            guard let count = expected[name] else {
                XCTAssertFalse(chip.exists, "no \(name) chip")
                continue
            }
            XCTAssertTrue(chip.waitForExistence(timeout: 10), "the \(name) chip")
            XCTAssertEqual(chip.label, count, name)
            XCTAssertGreaterThan(chip.frame.minX, last, "\(name) is right of the chip before it")
            XCTAssertLessThanOrEqual(chip.frame.maxX, app.windows.firstMatch.frame.maxX, name)
            last = chip.frame.maxX
        }
        XCTAssertFalse(app.staticTexts["merge-queue-empty"].exists)
        XCTAssertFalse(app.element("merge-queue-toggle").staticTexts["1 merging"].exists)
    }

    private func resumeAndCloseQueueRow(_ app: XCUIApplication) {
        scrollToTop(app)
        let toggle = app.element("merge-queue-toggle")
        waitForLabel(toggle, equals: "Merge queue, Lane paused, 1 merging, 1 fixing", timeout: 30)
        checkChips(app, ["paused": "1", "merging": "1", "fixing": "1"])
        app.element("merge-lane-acme/old:jk-resume").tap()
        XCTAssertTrue(app.element("merge-lane-acme/old:jk").waitForNonExistence(timeout: 30))
        waitForLabel(toggle, equals: "Merge queue, 1 merging, 1 fixing", timeout: 30)
        toggle.tap()
        XCTAssertTrue(app.element("merge-lane-acme/widgets:jk").waitForNonExistence(timeout: 30))
        XCTAssertEqual(toggle.value as? String, "collapsed")
        XCTAssertEqual(toggle.label, "Merge queue, 1 merging, 1 fixing")
        checkChips(app, ["merging": "1", "fixing": "1"])
    }

    private func checkLines(_ app: XCUIApplication, ids: QueueIds, alpha: String) {
        let (idA, idB, idD) = (ids.lead, ids.waiting, ids.failing)
        XCTAssertEqual(
            reveal(app, "thread-\(idA)-merge-status").label, "Approved for merge - updating with base")
        XCTAssertGreaterThanOrEqual(
            app.element("thread-\(idA)-merge-status").frame.minY, app.element("thread-\(idA)-title").frame.maxY)
        XCTAssertEqual(app.element("thread-\(idA)-stage").label, "Queued")
        XCTAssertEqual(app.element("thread-\(idA)-queue-mark").label, "Head")
        if let idB {
            XCTAssertEqual(
                reveal(app, "thread-\(idB)-merge-status").label, "Approved for merge - 2 of 2 in queue")
            XCTAssertEqual(app.element("thread-\(idB)-queue-mark").label, "2")
        }
        XCTAssertEqual(reveal(app, "thread-\(idD)-merge-status").label, "Approved for merge - fixing CI")
        XCTAssertEqual(app.element("thread-\(idD)-queue-mark").label, "Fixing")
        XCTAssertTrue(reveal(app, "thread-\(alpha)-title").exists)
        XCTAssertFalse(app.element("thread-\(alpha)-merge-status").exists)
        XCTAssertFalse(app.element("thread-\(alpha)-queue-mark").exists)
    }
}
