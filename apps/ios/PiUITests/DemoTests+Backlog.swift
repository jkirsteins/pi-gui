import XCTest

extension DemoTests {
    private func backlogRows(_ app: XCUIApplication) -> [String] {
        let query = app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier BEGINSWITH 'backlog-row-' AND NOT identifier ENDSWITH '-blocked'"))
        var seen = Set<String>()
        var rows: [(String, CGFloat)] = []
        for element in query.allElementsBoundByIndex where element.exists && !element.frame.isEmpty {
            let id = element.identifier
            if seen.insert(id).inserted {
                rows.append((String(id.dropFirst("backlog-row-".count)), element.frame.minY))
            }
        }
        return rows.sorted { $0.1 < $1.1 }.map { $0.0 }
    }

    private func waitForRows(
        _ app: XCUIApplication, _ expected: [String], file: StaticString = #filePath, line: UInt = #line
    ) {
        let deadline = Date().addingTimeInterval(10)
        var last: [String] = []
        while Date() < deadline {
            last = backlogRows(app)
            if last == expected { return }
            Thread.sleep(forTimeInterval: 0.25)
        }
        XCTFail("Expected rows \(expected), last were \(last)", file: file, line: line)
    }

    private func pick(_ app: XCUIApplication, menu: String, item: String) {
        let control = app.buttons[menu]
        XCTAssertTrue(control.waitForExistence(timeout: 10), "\(menu) shows")
        control.tap()
        let entry = app.buttons[item]
        XCTAssertTrue(entry.waitForExistence(timeout: 10), "\(item) shows in \(menu)")
        entry.tap()
    }

    private func noGroupHeaders(_ app: XCUIApplication) -> Bool {
        app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'backlog-group-'"))
            .count == 0
    }

    func testBacklogListControls() {
        let app = launchDemo()
        let open = app.tabBars.buttons["Backlog"]
        XCTAssertTrue(open.waitForExistence(timeout: 10))
        open.tap()
        XCTAssertTrue(app.navigationBars["pi-gui"].waitForExistence(timeout: 10), "the Backlog title is pi-gui")
        XCTAssertTrue(app.element("backlog-group-To Do").waitForExistence(timeout: 10))
        XCTAssertTrue(app.element("backlog-group-In Progress").exists)
        waitForRows(app, ["TASK-15", "TASK-40", "TASK-40.1", "TASK-12"])

        app.buttons["backlog-project"].tap()
        let offered = app.buttons.matching(
            NSPredicate(format: "label == 'pi-gui' AND identifier != 'backlog-project'")
        ).firstMatch
        XCTAssertTrue(offered.waitForExistence(timeout: 10), "the project picker offers pi-gui")
        offered.tap()

        pick(app, menu: "backlog-sort", item: "ID")
        pick(app, menu: "backlog-group", item: "No grouping")
        waitForRows(app, ["TASK-12", "TASK-15", "TASK-40", "TASK-40.1"])
        XCTAssertTrue(noGroupHeaders(app), "no group header shows")

        pick(app, menu: "backlog-sort", item: "Show done tasks")
        waitForRows(app, ["TASK-11", "TASK-12", "TASK-15", "TASK-40", "TASK-40.1"])

        pick(app, menu: "backlog-group", item: "Priority")
        for header in ["High", "Medium", "Low", "No priority"] {
            XCTAssertTrue(app.element("backlog-group-\(header)").waitForExistence(timeout: 10), "\(header) header")
        }
        waitForRows(app, ["TASK-12", "TASK-11", "TASK-15", "TASK-40", "TASK-40.1"])

        pick(app, menu: "backlog-filter", item: "Feature")
        waitForRows(app, ["TASK-12", "TASK-11"])
        let chip = app.element("backlog-chip-Type:feature")
        XCTAssertTrue(chip.waitForExistence(timeout: 10))
        XCTAssertEqual(chip.label, "Type: Feature")

        pick(app, menu: "backlog-filter", item: "Medium")
        waitForRows(app, ["TASK-11"])

        app.buttons["backlog-chips-clear"].tap()
        waitForRows(app, ["TASK-12", "TASK-11", "TASK-15", "TASK-40", "TASK-40.1"])
        XCTAssertTrue(app.element("backlog-chip-Type:feature").waitForNonExistence(timeout: 10))

        pick(app, menu: "backlog-filter", item: "Epic")
        waitForRows(app, ["TASK-40"])
        let epicChip = app.buttons["backlog-chip-type-flag:epic"]
        XCTAssertTrue(epicChip.waitForExistence(timeout: 10))
        epicChip.tap()
        waitForRows(app, ["TASK-12", "TASK-11", "TASK-15", "TASK-40", "TASK-40.1"])
        XCTAssertTrue(epicChip.waitForNonExistence(timeout: 10))

        filterByMilestoneLabelAndReadiness(app)
    }

    private func filterByMilestoneLabelAndReadiness(_ app: XCUIApplication) {
        pick(app, menu: "backlog-filter", item: "v1")
        waitForRows(app, ["TASK-12", "TASK-11", "TASK-15"])

        pick(app, menu: "backlog-filter", item: "v1")
        pick(app, menu: "backlog-filter", item: "ios")
        waitForRows(app, ["TASK-12", "TASK-11"])

        pick(app, menu: "backlog-filter", item: "ios")
        pick(app, menu: "backlog-filter", item: "Blocked")
        waitForRows(app, ["TASK-15"])
        XCTAssertTrue(app.element("backlog-row-TASK-15-blocked").waitForExistence(timeout: 10))

        pick(app, menu: "backlog-filter", item: "Blocked")
        let search = app.searchFields["Search tasks"]
        XCTAssertTrue(search.waitForExistence(timeout: 10))
        search.tap()
        search.typeText("docs")
        waitForRows(app, ["TASK-40", "TASK-40.1"])
    }

    func testThreadTaskOpensItsDetail() {
        let app = launchDemo()
        let task = app.buttons["thread-demo-1-task"]
        XCTAssertTrue(task.waitForExistence(timeout: 10))
        task.tap()
        let id = app.staticTexts["backlog-detail-id"]
        waitForLabel(id, equals: "TASK-12", timeout: 10)
        XCTAssertTrue(app.tabBars.buttons["Backlog"].isSelected, "the Backlog tab is selected")
        waitForLabel(app.staticTexts["backlog-detail-title"], equals: "Add an offline banner", timeout: 10)
        waitForLabel(app.staticTexts["backlog-detail-status"], equals: "In Progress", timeout: 10)
        waitForLabel(app.staticTexts["backlog-detail-priority"], equals: "High", timeout: 10)
        waitForLabel(app.staticTexts["backlog-detail-type"], equals: "Feature", timeout: 10)
        waitForLabel(app.staticTexts["backlog-detail-milestone"], equals: "v1", timeout: 10)
        XCTAssertTrue(app.element("backlog-label-ios").exists)
        XCTAssertTrue(app.element("backlog-label-ui").exists)
        XCTAssertTrue(app.buttons["backlog-link-TASK-11"].exists)

        func section(_ name: String) -> XCUIElement { app.element("backlog-section-\(name)") }
        func has(_ name: String, _ text: String) -> Bool {
            section(name).descendants(matching: .staticText).matching(
                NSPredicate(format: "label CONTAINS %@", text)
            ).firstMatch.waitForExistence(timeout: 10)
        }
        XCTAssertTrue(section("description").waitForExistence(timeout: 10))
        XCTAssertTrue(has("description", "Show it at the top"))
        XCTAssertTrue(section("criteria").exists)
        let first = app.element("backlog-criterion-0")
        let second = app.element("backlog-criterion-1")
        XCTAssertTrue(first.waitForExistence(timeout: 10))
        XCTAssertEqual(first.value as? String, "checked")
        XCTAssertEqual(second.value as? String, "unchecked")
        for name in ["plan", "notes", "summary"] { XCTAssertTrue(section(name).exists, "\(name) shows") }
        XCTAssertTrue(has("comments", "Looks good on iPad too."))
        XCTAssertTrue(has("references", "apps/ios/Pi/Views/BannerBar.swift"))
        XCTAssertFalse(app.element("composer-field").exists, "the thread did not open")

        app.buttons["backlog-link-TASK-11"].tap()
        waitForLabel(app.staticTexts["backlog-detail-id"], equals: "TASK-11", timeout: 10)
        XCTAssertTrue(has("description", "A demo task."))

        let back = app.navigationBars.buttons["BackButton"]
        XCTAssertTrue(back.waitForExistence(timeout: 10))
        back.tap()
        XCTAssertTrue(app.element("backlog-row-TASK-12").waitForExistence(timeout: 10), "the list shows again")
    }
}
