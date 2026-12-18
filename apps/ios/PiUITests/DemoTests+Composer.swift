import XCTest

extension DemoTests {
    private func placeholder(_ field: XCUIElement) -> String {
        field.placeholderValue ?? ""
    }

    func testComposerLooksLikeTheDesktop() {
        let app = launchDemo()
        openThread(app, id: "demo-2")
        let field = app.element("composer-field")
        XCTAssertEqual(
            placeholder(field), "Ask pi to inspect the repo, run a fix, or continue the current thread...")
        XCTAssertEqual(app.element("composer-model").label, "claude-bridge:claude-opus-5-5")
        XCTAssertEqual(app.element("composer-thinking").label, "medium")
        XCTAssertTrue(app.buttons["composer-attach"].exists)
        XCTAssertFalse(app.buttons["composer-attach"].isEnabled)
        XCTAssertTrue(app.buttons["send"].exists)
        XCTAssertFalse(app.buttons["send"].isEnabled)
        XCTAssertFalse(app.buttons["stop"].exists)
        XCTAssertFalse(app.element("composer-running").exists)
        waitForLabel(app.staticTexts["card-heading"], equals: "Approve the dark mode design", timeout: 10)
        XCTAssertEqual(app.buttons["card-option-0"].label, "Confirm")
        XCTAssertTrue(app.buttons["card-toggle"].exists)
        XCTAssertEqual(app.buttons["card-close"].label, "Cancel")

        app.buttons["card-toggle"].tap()
        XCTAssertTrue(app.buttons["card-option-0"].waitForNonExistence(timeout: 5), "the options hide")
        XCTAssertTrue(app.staticTexts["card-heading"].exists, "the heading stays")
        app.buttons["card-toggle"].tap()
        XCTAssertTrue(app.buttons["card-option-0"].waitForExistence(timeout: 5), "the options show again")

        field.tap()
        field.typeText("Ship it")
        XCTAssertTrue(app.buttons["send"].isEnabled)

        let empty = field.frame.height
        field.typeText("\n\n")
        XCTAssertGreaterThan(field.frame.height, empty, "the field grows")
        field.typeText("\n\n\n\n\n\n\n\n")
        let capped = field.frame.height
        field.typeText("\n\n\n\n")
        XCTAssertEqual(field.frame.height, capped, accuracy: 1, "the field stops growing at 6 lines")
    }

    func testComposerSteersQueuesAndStopsWhileRunning() {
        let app = launchDemo()
        openThread(app, id: "demo-1")
        XCTAssertTrue(app.element("composer-running").exists)
        XCTAssertTrue(app.element("reply-streaming-44").exists)
        XCTAssertTrue(app.buttons["stop"].exists)
        for id in ["send", "steer", "queue"] { XCTAssertFalse(app.buttons[id].exists) }

        let field = app.element("composer-field")
        field.tap()
        field.typeText("Use X")
        XCTAssertTrue(app.buttons["steer"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["queue"].exists)
        XCTAssertFalse(app.buttons["stop"].exists)
        app.buttons["steer"].tap()
        XCTAssertTrue(app.staticTexts["Use X"].waitForExistence(timeout: 3), "a steer shows at once")
        XCTAssertEqual(field.value as? String ?? "", placeholder(field), "the field is empty")
        XCTAssertTrue(app.buttons["stop"].waitForExistence(timeout: 5))

        app.buttons["stop"].tap()
        XCTAssertTrue(app.buttons["send"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["stop"].waitForNonExistence(timeout: 10))
        XCTAssertTrue(app.element("composer-running").waitForNonExistence(timeout: 10))
        XCTAssertTrue(app.element("reply-streaming-44").waitForNonExistence(timeout: 10))
    }

    func testComposerShowsStaleAndPending() {
        var app = launchDemo(environment: ["PI_TEST_COMPOSER": "stale"])
        openThread(app, id: "demo-2")
        XCTAssertTrue(app.element("card-option-0").waitForExistence(timeout: 10))
        XCTAssertFalse(app.element("composer-field").isEnabled)
        for id in ["send", "card-toggle", "card-close", "card-option-0"] {
            XCTAssertFalse(app.element(id).isEnabled, "\(id) is disabled")
        }
        let error = app.element("composer-error")
        XCTAssertEqual(error.label, "Not confirmed: the connection was lost.")
        XCTAssertLessThanOrEqual(error.frame.maxY, app.element("composer").frame.minY + 1)
        app.terminate()

        app = launchDemo(environment: ["PI_TEST_COMPOSER": "pending"])
        openThread(app, id: "demo-2")
        XCTAssertTrue(app.element("composer-pending").waitForExistence(timeout: 10))
        XCTAssertTrue(app.element("card-pending").exists)
        XCTAssertFalse(app.element("send").isEnabled)
    }

    func testCardOptionsScrollSideways() {
        let app = launchDemo(environment: ["PI_TEST_COMPOSER": "many-options"])
        openThread(app, id: "demo-2")
        XCTAssertTrue(app.element("card-option-0").waitForExistence(timeout: 10))
        let last = app.element("card-option-9")
        var swipes = 0
        while !last.isHittable && swipes < 5 {
            app.element("card-options").swipeLeft()
            swipes += 1
        }
        XCTAssertTrue(last.isHittable, "the last option can be reached")
        XCTAssertGreaterThanOrEqual(last.frame.width, 43.5)
        XCTAssertGreaterThanOrEqual(last.frame.height, 43.5)
        XCTAssertTrue(app.windows.firstMatch.frame.contains(last.frame), "the last option is inside the window")
    }

    func testCardPendingSpinnerStaysInView() {
        let app = launchDemo(environment: ["PI_TEST_COMPOSER": "many-options,pending"])
        openThread(app, id: "demo-2")
        let spinner = app.element("card-pending")
        XCTAssertTrue(spinner.waitForExistence(timeout: 10))
        XCTAssertTrue(app.windows.firstMatch.frame.contains(spinner.frame), "the spinner is inside the window")
        XCTAssertTrue(app.element("composer").frame.contains(spinner.frame), "the spinner is inside the composer")
    }

    func testComposerShowsAttachmentsAndUploadProgress() {
        var app = launchDemo(environment: ["PI_TEST_COMPOSER": "attachments"])
        openThread(app, id: "demo-3")
        let photo = app.element("attachment-1")
        XCTAssertTrue(photo.waitForExistence(timeout: 10))
        XCTAssertEqual(photo.label, "photo.jpg")
        let file = app.element("attachment-2")
        XCTAssertTrue(file.exists)
        XCTAssertTrue(file.label.contains("notes.txt"), file.label)
        XCTAssertTrue(file.label.contains("2 KB"), file.label)
        for (id, name) in [(1, "photo.jpg"), (2, "notes.txt")] {
            let remove = app.buttons["attachment-remove-\(id)"]
            XCTAssertTrue(remove.isHittable, "the remove button of \(name) is hittable")
            XCTAssertEqual(remove.label, "Remove \(name)")
            XCTAssertGreaterThanOrEqual(remove.frame.width, 43.5)
            XCTAssertGreaterThanOrEqual(remove.frame.height, 43.5)
        }
        XCTAssertTrue(app.buttons["send"].isEnabled, "attachments alone can be sent")

        app.buttons["composer-attach"].tap()
        XCTAssertTrue(app.buttons["Photo Library"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Choose File"].exists)
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.15)).tap()
        XCTAssertTrue(app.buttons["Photo Library"].waitForNonExistence(timeout: 5), "the menu closes")
        app.terminate()

        app = launchDemo(environment: ["PI_TEST_COMPOSER": "uploading"])
        openThread(app, id: "demo-3")
        let upload = app.element("composer-upload")
        XCTAssertTrue(upload.waitForExistence(timeout: 10))
        XCTAssertEqual(upload.label, "Uploading 1 of 2 - 47%")
        XCTAssertFalse(app.buttons["send"].isEnabled)
    }
}
