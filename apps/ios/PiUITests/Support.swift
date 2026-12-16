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

extension XCUIApplication {
    func element(_ identifier: String) -> XCUIElement {
        descendants(matching: .any).matching(identifier: identifier).firstMatch
    }
}

extension XCUIApplication {
    /// Pops the thread screen with the edge swipe; a tap on the back button does not pop it in the simulator.
    func goBack() {
        coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
            .press(forDuration: 0.1, thenDragTo: coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5)))
        XCTAssertTrue(textFields["composer-field"].waitForNonExistence(timeout: 10), "back to the thread list")
    }
}
