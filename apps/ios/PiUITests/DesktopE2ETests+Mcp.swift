import XCTest

extension DesktopE2ETests {
    func testContinuesAHelpersRunWithoutAnMcpServer() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let payload = environment["PI_E2E_PAYLOAD"], let helper = environment["PI_E2E_HELPER"] else {
            XCTFail("PI_E2E_PAYLOAD or PI_E2E_HELPER is missing")
            return
        }
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 30)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()

        let deadline = Date().addingTimeInterval(180)
        var lead: String?
        while lead == nil, Date() < deadline {
            lead = app.threadId(titled: "Lead")
            if lead == nil { Thread.sleep(forTimeInterval: 0.5) }
        }
        app.element("thread-\(try XCTUnwrap(lead, "the thread Lead shows after Allow"))-title").tap()
        let pill = app.element("pill-\(helper)")
        XCTAssertTrue(pill.waitForExistence(timeout: 60), "the helper has a pill")
        pill.tap()

        let heading = app.staticTexts["mcp-card-heading"]
        waitForLabel(heading, equals: "Waiting for MCP server \"srv\"", timeout: 120)
        XCTAssertEqual(app.buttons["mcp-card-sign-in"].label, "Sign in")
        XCTAssertEqual(app.buttons["mcp-card-skip"].label, "Continue without it")
        XCTAssertTrue(app.staticTexts["read-only-notice"].exists, "the thread is read-only")

        app.buttons["mcp-card-skip"].tap()
        XCTAssertTrue(heading.waitForNonExistence(timeout: 60), "the card goes away")
    }
}
