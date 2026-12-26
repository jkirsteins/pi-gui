import XCTest

enum Screen: String {
    case pairing, pairingError, scanner, threadList, thread
}

extension XCTestCase {
    // Walks pairing, the pairing error, the scanner, the thread list and two thread screens.
    @MainActor
    func walkScreens(_ visit: (XCUIApplication, String, Screen, XCUIElement?) -> Void) {
        let app = XCUIApplication()
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 20)
        visit(app, "pairing", .pairing, nil)

        app.buttons["Pair"].tap()
        XCTAssertTrue(app.staticTexts["pairing-error"].waitForExistence(timeout: 10), "the empty code is refused")
        visit(app, "pairing-error", .pairingError, nil)

        app.buttons["Scan QR code"].tap()
        XCTAssertTrue(app.navigationBars["Scan QR code"].waitForExistence(timeout: 10))
        XCTAssertTrue(
            app.staticTexts["The camera is not available. Paste the code instead."].waitForExistence(timeout: 5))
        visit(app, "scanner", .scanner, nil)
        app.buttons["Cancel"].tap()
        XCTAssertTrue(app.navigationBars["Scan QR code"].waitForNonExistence(timeout: 10))

        app.buttons["Try demo"].tap()
        waitForLabel(app.staticTexts["banner-title"], equals: "Demo", timeout: 10)
        XCTAssertTrue(app.element("thread-demo-1-title").waitForExistence(timeout: 10))
        // The demo's running thread streams only for a short time, so it comes first.
        for (id, name) in [("demo-1", "thread-running"), ("demo-2", "thread-card")] {
            app.element("thread-\(id)-title").tap()
            XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
            if id == "demo-2" {
                XCTAssertTrue(app.staticTexts["card-heading"].waitForExistence(timeout: 10))
            } else {
                XCTAssertTrue(app.buttons["stop"].waitForExistence(timeout: 10))
            }
            XCTAssertTrue(app.buttons["intent-button"].waitForExistence(timeout: 10), "the Intent button shows")
            let detail = app.staticTexts["banner-detail"]
            visit(app, name, .thread, detail.exists ? detail : app.staticTexts["banner-title"])
            app.tapBack()
            if id == "demo-1" { visit(app, "thread-list", .threadList, nil) }
        }
    }
}

@MainActor
final class LayoutTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = true
    }

    func testScreensDoNotOverlapOrClip() {
        walkScreens { app, name, screen, top in
            let bottom: XCUIElement? =
                switch screen {
                case .thread: app.element("composer")
                case .threadList: app.tabBars.firstMatch
                default: nil
                }
            assertCleanLayout(app, screen: name, topChrome: top, bottomChrome: bottom)
        }
    }

    func testControlsAreBigEnoughToTap() {
        walkScreens { app, name, screen, _ in
            let small = tooSmall(app, screen)
            XCTAssertTrue(small.isEmpty, "\(name): controls under 44 x 44 points: \(small.joined(separator: "; "))")
        }
    }

    private func tooSmall(_ app: XCUIApplication, _ screen: Screen) -> [String] {
        var queries: [XCUIElementQuery] = []
        switch screen {
        case .pairing, .pairingError, .scanner:
            queries = [.button, .textField, .link, .switch].map { app.descendants(matching: $0) }
        case .threadList:
            queries = [.button, .link, .switch].map { app.descendants(matching: $0) }
            let rows = NSPredicate(format: "identifier MATCHES %@", "thread-[^-]+-[^-]+")
            queries.append(app.descendants(matching: .any).matching(rows))
        case .thread:
            queries = [
                app.navigationBars.descendants(matching: .button),
                app.element("composer").descendants(matching: .button),
            ]
        }
        return smallElements(queries)
    }

    private func smallElements(_ queries: [XCUIElementQuery]) -> [String] {
        var small: [String] = []
        for query in queries {
            for element in query.allElementsBoundByIndex where element.exists && element.isHittable {
                let size = element.frame.size
                if size.width < 43.5 || size.height < 43.5 {
                    small.append("\"\(element.label)\" id \(element.identifier) \(size.width) x \(size.height)")
                }
            }
        }
        return small
    }

    func testTranscriptControlsAreBigEnoughToTap() {
        let app = XCUIApplication()
        app.launch()
        app.buttons["Try demo"].tap()
        waitForLabel(app.staticTexts["banner-title"], equals: "Demo", timeout: 20)
        for id in ["demo-2", "demo-3", "demo-4"] {
            let row = app.element("thread-\(id)-title")
            XCTAssertTrue(row.waitForExistence(timeout: 10), "\(id) is listed")
            row.tap()
            XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))
            let transcript = app.element("transcript")
            XCTAssertTrue(transcript.waitForExistence(timeout: 10))
            for _ in 0..<8 { transcript.swipeDown() }
            var last = ""
            var unchanged = 0
            for step in 0..<16 where unchanged < 2 {
                let small = smallElements([transcript.descendants(matching: .button)])
                XCTAssertTrue(
                    small.isEmpty, "\(id) step \(step): buttons under 44 x 44 points: \(small.joined(separator: "; "))")
                transcript.swipeUp()
                let seen = transcript.descendants(matching: .staticText).allElementsBoundByIndex
                    .filter { $0.exists }.map(\.label).joined(separator: "|")
                unchanged = seen == last ? unchanged + 1 : 0
                last = seen
            }
            app.tapBack()
        }
    }
}
