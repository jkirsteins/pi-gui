import XCTest

extension DesktopE2ETests {
    func testShowsLargeImageProgressAndSwipesImages() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let payload = environment["PI_E2E_PAYLOAD"], let want = environment["PI_E2E_WANT_FILE"],
            let gifPath = environment["PI_E2E_GIF"]
        else {
            XCTFail("the environment is missing")
            return
        }
        let app = pairAndOpenAlpha(payload)

        let gif = app.element("image-file:\(gifPath)")
        XCTAssertTrue(gif.waitForExistence(timeout: 120), "the GIF's placeholder shows")
        waitForValue(gif, "held", timeout: 60)
        XCTAssertTrue(shows(app, "5.0 MB"), "the placeholder names the size")
        XCTAssertTrue(shows(app, "Tap to load"), "the placeholder asks for a tap")
        let attachment = app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier BEGINSWITH 'image-att:'")
        ).firstMatch
        XCTAssertTrue(attachment.waitForExistence(timeout: 30))
        waitForValue(attachment, "loaded", timeout: 120)

        gif.tap()
        assertProgress(app, app, percent: "40%", text: "2.0 of 5.0 MB")

        attachment.tap()
        let viewer = app.element("image-viewer")
        XCTAssertTrue(viewer.waitForExistence(timeout: 10), "the viewer opens")
        let last = viewerImage(app, "last.png")
        let fitted = last.frame.width
        last.pinch(withScale: 2.5, velocity: 2)
        XCTAssertGreaterThan(last.frame.width, fitted * 1.2, "a pinch makes the picture larger")
        last.doubleTap()
        XCTAssertEqual(last.frame.width, fitted, accuracy: 2, "a double tap undoes the zoom")

        viewer.swipeRight()
        assertProgress(app, viewer, percent: "40%", text: "2.0 of 5.0 MB")
        ask("further", want)
        assertProgress(app, viewer, percent: "80%", text: "4.0 of 5.0 MB")
        ask("release", want)
        _ = viewerImage(app, "moving.gif")

        viewer.swipeRight()
        _ = viewerImage(app, "second.png")
        viewer.swipeRight()
        _ = viewerImage(app, "first.png")

        ask("reply", want)
        Thread.sleep(forTimeInterval: 3)
        _ = viewerImage(app, "first.png")
        app.buttons["Close"].tap()
        XCTAssertTrue(viewer.waitForNonExistence(timeout: 10), "Close closes the viewer")
        XCTAssertTrue(app.scrollViews["transcript"].waitForExistence(timeout: 10))
    }

    private func pairAndOpenAlpha(_ payload: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 30)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()
        XCTAssertTrue(alphaRow(app).waitForExistence(timeout: 180), "the thread Alpha shows after Allow")
        alphaRow(app).tap()
        return app
    }

    private func shows(_ app: XCUIApplication, _ text: String) -> Bool {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text))
            .firstMatch.waitForExistence(timeout: 10)
    }

    private func waitForValue(
        _ element: XCUIElement, _ value: String, timeout: TimeInterval, line: UInt = #line
    ) {
        // iOS puts a space, whose kind depends on the locale, before a percent sign.
        func current() -> String? { (element.value as? String)?.filter { !$0.isWhitespace } }
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if element.exists, current() == value { return }
            Thread.sleep(forTimeInterval: 0.25)
        }
        let last = element.exists ? String(describing: element.value) : "(missing)"
        XCTFail("Expected value \"\(value)\", last was \"\(last)\"", line: line)
    }

    private func assertProgress(
        _ app: XCUIApplication, _ inside: XCUIElement, percent: String, text: String
    ) {
        let bar = inside.progressIndicators.matching(identifier: "image-progress").firstMatch
        XCTAssertTrue(bar.waitForExistence(timeout: 120), "the bar shows")
        waitForValue(bar, percent, timeout: 120)
        waitForLabel(
            inside.staticTexts.matching(identifier: "image-progress-text").firstMatch, equals: text, timeout: 30)
    }

    /// The viewer's picture on screen; the pages next to it can exist off screen.
    private func viewerImage(_ app: XCUIApplication, _ name: String) -> XCUIElement {
        let image = app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier == 'viewer-image' AND label == %@", name)
        ).firstMatch
        let shown = expectation(for: NSPredicate(format: "exists == true AND hittable == true"), evaluatedWith: image)
        wait(for: [shown], timeout: 120)
        return image
    }

    /// Asks the harness for a step, and waits until it has done it.
    private func ask(_ step: String, _ path: String) {
        XCTAssertTrue(FileManager.default.createFile(atPath: path, contents: Data(step.utf8)))
        let deadline = Date().addingTimeInterval(180)
        while FileManager.default.fileExists(atPath: path), Date() < deadline {
            Thread.sleep(forTimeInterval: 0.25)
        }
        XCTAssertFalse(FileManager.default.fileExists(atPath: path), "the harness did the step \(step)")
    }
}
