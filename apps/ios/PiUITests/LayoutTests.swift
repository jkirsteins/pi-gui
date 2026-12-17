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
            XCTAssertTrue(app.textFields["composer-field"].waitForExistence(timeout: 10))
            if id == "demo-2" {
                XCTAssertTrue(app.staticTexts["card-heading"].waitForExistence(timeout: 10))
            } else {
                XCTAssertTrue(app.buttons["Stop"].waitForExistence(timeout: 10))
            }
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
        walkScreens { app, name, _, top in
            assertCleanLayout(app, screen: name, topChrome: top)
        }
    }

    func testScreensPaintTheTheme() {
        let dark = (ProcessInfo.processInfo.environment["PI_LAYOUT_APPEARANCE"] ?? "light") == "dark"
        let main: UInt32 = dark ? 0x1d1d1c : 0xffffff
        let sidebar: UInt32 = dark ? 0x181817 : 0xf6f6f6
        walkScreens { app, name, screen, top in
            let want = screen == .threadList ? sidebar : main
            let window = app.windows.element(boundBy: 0).frame
            var row = window.midY
            if let top {
                let band = app.scrollViews["transcript"].frame
                row = (top.frame.maxY + 8 + band.maxY) / 2
            }
            guard let got = pixel(column: 4, row: row, windowWidth: window.width) else {
                XCTFail("\(name): no screenshot pixel")
                return
            }
            let wanted = [(want >> 16) & 0xFF, (want >> 8) & 0xFF, want & 0xFF].map { Int($0) }
            let close = zip(got, wanted).allSatisfy { abs($0 - $1) <= 3 }
            XCTAssertTrue(close, "\(name): pixel \(got), want \(wanted)")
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
            queries = [app.navigationBars.descendants(matching: .button)]
        }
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

    private func pixel(column: CGFloat, row: CGFloat, windowWidth: CGFloat) -> [Int]? {
        guard let image = XCUIScreen.main.screenshot().image.cgImage else { return nil }
        let scale = CGFloat(image.width) / windowWidth
        guard let cropped = image.cropping(to: CGRect(x: column * scale, y: row * scale, width: 1, height: 1)),
            let space = CGColorSpace(name: CGColorSpace.sRGB)
        else { return nil }
        var bytes = [UInt8](repeating: 0, count: 4)
        let drew = bytes.withUnsafeMutableBytes { buffer -> Bool in
            guard
                let context = CGContext(
                    data: buffer.baseAddress, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                    space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { return false }
            context.draw(cropped, in: CGRect(x: 0, y: 0, width: 1, height: 1))
            return true
        }
        return drew ? bytes.prefix(3).map { Int($0) } : nil
    }
}
