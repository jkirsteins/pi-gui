import XCTest

enum Screen: String {
    case pairing, pairingError, scanner, threadList, settings
}

extension XCTestCase {
    // Walks pairing, the pairing error, the scanner, and the unreachable phone's thread list and Settings.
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

        // A paired phone whose desktop is unreachable shows the thread list and Settings.
        app.terminate()
        do {
            try app.launchUnreachable()
        } catch {
            XCTFail("no test pairing: \(error)")
            return
        }
        XCTAssertTrue(app.navigationBars["Threads"].waitForExistence(timeout: 10))
        visit(app, "thread-list", .threadList, nil)
        app.tabBars.buttons["Settings"].tap()
        XCTAssertTrue(app.element("settings-connection").waitForExistence(timeout: 10))
        visit(app, "settings", .settings, nil)
    }
}

@MainActor
final class LayoutTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = true
    }

    func testScreensDoNotOverlapOrClip() {
        walkScreens { app, name, screen, top in
            let bottom = screen == .threadList || screen == .settings ? app.tabBars.firstMatch : nil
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
        var queries = [XCUIElement.ElementType.button, .textField, .link, .switch].map { app.descendants(matching: $0) }
        if screen == .threadList || screen == .settings {
            queries.append(app.tabBars.descendants(matching: .button))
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
}
