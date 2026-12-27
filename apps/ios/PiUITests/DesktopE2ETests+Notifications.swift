import XCTest

extension DesktopE2ETests {
    // Springboard's swipe buttons often have no hit point while they animate.
    private func tapAtCenter(_ element: XCUIElement) {
        element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    }

    private func pullDownNotificationCenter(_ springboard: XCUIApplication) {
        let top = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0))
        let bottom = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.8))
        top.press(forDuration: 0.1, thenDragTo: bottom)
    }

    // The simulator locks its screen after a few idle minutes, and a tap on a locked screen does not open the app.
    private func unlock(_ springboard: XCUIApplication) {
        let bottom = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.99))
        let middle = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        bottom.press(forDuration: 0.1, thenDragTo: middle)
        XCUIDevice.shared.press(.home)
    }

    // The harness pushes every 5 seconds while this file exists; pushes while a row is swiped reset it.
    private func wantNotification(_ wanted: Bool) {
        guard let path = ProcessInfo.processInfo.environment["PI_E2E_WANT_FILE"] else { return }
        if wanted {
            FileManager.default.createFile(atPath: path, contents: Data())
        } else {
            try? FileManager.default.removeItem(atPath: path)
        }
    }

    private func notification(_ springboard: XCUIApplication, containing text: String) -> XCUIElement {
        pullDownNotificationCenter(springboard)
        let item = springboard.descendants(matching: .any).matching(identifier: "NotificationShortLookView")
            .matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
        if !item.waitForExistence(timeout: 5) {
            wantNotification(true)
            _ = item.waitForExistence(timeout: 150)
            wantNotification(false)
            Thread.sleep(forTimeInterval: 8)
        }
        return item
    }

    // New pushes keep rebuilding the list, which can reset a swiped row, so a failed try starts over.
    private func choose(_ option: String, in springboard: XCUIApplication, of text: String) {
        for attempt in 1...8 {
            if attempt > 1 { XCUIDevice.shared.press(.home) }
            let item = notification(springboard, containing: text)
            guard item.exists else { continue }
            item.swipeLeft()
            let view = springboard.buttons["View"]
            guard view.waitForExistence(timeout: 10) else { continue }
            tapAtCenter(view)
            let action = springboard.buttons[option]
            guard action.waitForExistence(timeout: 15) else { continue }
            tapAtCenter(action)
            return
        }
        XCTFail("could not choose \(option) on a notification with \(text)")
    }

    func testNotificationActionAnswersItsCard() throws {
        guard let payload = ProcessInfo.processInfo.environment["PI_E2E_PAYLOAD"], !payload.isEmpty else {
            XCTFail("PI_E2E_PAYLOAD is missing")
            return
        }
        let options = ["Merge and archive", "Merge, keep open", "Not yet"]
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_QUICK_OPTIONS"] = String(
            data: try JSONEncoder().encode(options), encoding: .utf8)
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 30)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()
        XCTAssertTrue(alphaRow(app).waitForExistence(timeout: 180), "the thread Alpha shows after Allow")
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = springboard.buttons["Allow"]
        // The simulator keeps an earlier answer to the permission alert after the app is reinstalled.
        if allow.waitForExistence(timeout: 30) { allow.tap() }

        app.terminate()
        choose("Merge, keep open", in: springboard, of: "Merge it?")
        Thread.sleep(forTimeInterval: 15)
        XCTAssertNotEqual(app.state, .runningForeground, "the answer does not open the app")

        XCUIDevice.shared.press(.home)
        choose("Not yet", in: springboard, of: "Merge it?")
        // Like the tap test: tap the banner, not a row of the open Notification Center.
        XCUIDevice.shared.press(.home)
        let followUp = springboard.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS %@", "Could not answer \"Not yet\"")
        )
        .firstMatch
        XCTAssertTrue(followUp.waitForExistence(timeout: 90), "the follow-up notification shows")
        followUp.tap()
        assertOpensAlpha(app, timeout: 90)
    }

    func testNotificationTapSwitchesThreadInPlace() throws {
        guard let payload = ProcessInfo.processInfo.environment["PI_E2E_PAYLOAD"], !payload.isEmpty else {
            XCTFail("PI_E2E_PAYLOAD is missing")
            return
        }
        let app = XCUIApplication()
        app.launch()
        waitForLabel(app.staticTexts["banner-title"], equals: "Not paired", timeout: 30)
        let field = app.textFields["Pairing code"]
        field.tap()
        field.typeText(payload)
        app.buttons["Pair"].tap()
        XCTAssertTrue(alphaRow(app).waitForExistence(timeout: 180), "the thread Alpha shows after Allow")

        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = springboard.buttons["Allow"]
        XCTAssertTrue(allow.waitForExistence(timeout: 30), "the permission alert shows")
        allow.tap()

        alphaRow(app).tap()
        app.element("composer-field").tap()
        app.element("composer-field").typeText("alpha draft")
        app.tapBack()
        XCTAssertTrue(threadRow(app, "Bravo").waitForExistence(timeout: 30), "the thread Bravo shows")
        threadRow(app, "Bravo").tap()
        app.element("composer-field").tap()
        app.element("composer-field").typeText("bravo draft")
        for _ in 1...3 { app.scrollViews["transcript"].swipeDown() }

        tapBannerWithRetries(springboard)
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15), "the app comes to the front")
        XCTAssertTrue(app.navigationBars["Alpha"].waitForExistence(timeout: 60), "the Alpha thread opens")
        waitForComposer(app, equals: "alpha draft", timeout: 10)
        assertInView(app, "ALPHA-END", timeout: 10)
        app.tapBack()
        XCTAssertTrue(threadRow(app, "Bravo").waitForExistence(timeout: 10), "one Back leads to the thread list")
    }

    // A banner shows for a few seconds after each push; under load a query can miss it, so go home and look again.
    private func tapBannerWithRetries(_ springboard: XCUIApplication) {
        let predicate = NSPredicate(format: "label CONTAINS 'needs your attention'")
        for _ in 1...12 {
            XCUIDevice.shared.press(.home)
            let banner = springboard.descendants(matching: .any).matching(predicate).firstMatch
            if banner.waitForExistence(timeout: 20) {
                banner.tap()
                return
            }
        }
        XCTFail("no notification banner showed in 12 tries of 20 seconds")
    }
}
