import XCTest

extension XCTestCase {
    @MainActor
    func waitForLabel(
        _ element: XCUIElement, equals expected: String, timeout: TimeInterval, file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if element.exists, element.label == expected { return }
            Thread.sleep(forTimeInterval: 0.25)
        }
        let last = element.exists ? element.label : "(missing)"
        XCTFail("Expected label \"\(expected)\", last was \"\(last)\"", file: file, line: line)
    }
}

extension XCUIElement {
    func waitForSelected(timeout: TimeInterval) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if exists, isSelected { return true }
            Thread.sleep(forTimeInterval: 0.25)
        }
        return false
    }
}

extension XCUIApplication {
    func element(_ identifier: String) -> XCUIElement {
        descendants(matching: .any).matching(NSPredicate(format: "identifier == %@", identifier)).firstMatch
    }
}

extension XCUIApplication {
    func tapBack() {
        let back = navigationBars.buttons["BackButton"]
        XCTAssertTrue(back.waitForExistence(timeout: 10), "the Back button shows")
        back.tap()
        XCTAssertTrue(element("composer-field").waitForNonExistence(timeout: 10), "back to the thread list")
    }

    // The row's thread id, found by its title part, for threads whose id the test does not know.
    func threadId(titled title: String) -> String? {
        let part = descendants(matching: .any).matching(
            NSPredicate(format: "identifier ENDSWITH '-title' AND label == %@", title)
        )
        .firstMatch
        guard part.exists else { return nil }
        return String(part.identifier.dropFirst("thread-".count).dropLast("-title".count))
    }
}
