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
