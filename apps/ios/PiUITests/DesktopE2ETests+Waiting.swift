import XCTest

extension DesktopE2ETests {
    func sendTwoAndCancelTheFirst(_ app: XCUIApplication) {
        send(app, "cancel me")
        send(app, "while offline")
        let labels = app.staticTexts.matching(identifier: "waiting-label")
        let texts = app.staticTexts.matching(identifier: "waiting-text")
        waitForCount(texts, 2)
        XCTAssertEqual(texts.element(boundBy: 0).label, "cancel me")
        XCTAssertEqual(texts.element(boundBy: 1).label, "while offline")
        for index in 0..<2 {
            XCTAssertEqual(labels.element(boundBy: index).label, "Sends when connected")
        }
        app.buttons.matching(identifier: "waiting-cancel").element(boundBy: 0).tap()
        waitForCount(texts, 1)
        XCTAssertEqual(texts.element(boundBy: 0).label, "while offline")
    }

    private func waitForCount(_ query: XCUIElementQuery, _ count: Int) {
        let deadline = Date().addingTimeInterval(10)
        while query.count != count, Date() < deadline { Thread.sleep(forTimeInterval: 0.2) }
        XCTAssertEqual(query.count, count)
    }
}
