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

    func testTranscriptDragClosesTheKeyboard() {
        let app = launchDemo()
        openThread(app, id: "demo-2")
        app.element("composer-field").tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        let start = app.element("transcript").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        let end = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98))
        start.press(forDuration: 0.1, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.1)
        XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 5), "the keyboard closes")
    }

    private func flick(_ transcript: XCUIElement, down: Bool) {
        let from: CGFloat = down ? 0.45 : 0.85
        let target: CGFloat = down ? 0.85 : 0.45
        transcript.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: from)).press(
            forDuration: 0.05,
            thenDragTo: transcript.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: target)),
            withVelocity: .default, thenHoldForDuration: 0.3)
    }

    private func nudge(_ app: XCUIApplication, toReveal option: XCUIElement) {
        let transcript = app.element("transcript")
        var passes = 0
        while !option.isHittable, passes < 10 {
            let below = option.exists && option.frame.minY > transcript.frame.midY
            let from: CGFloat = below ? 0.8 : 0.5
            let target: CGFloat = below ? 0.5 : 0.8
            transcript.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: from)).press(
                forDuration: 0.05,
                thenDragTo: transcript.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: target)),
                withVelocity: .slow, thenHoldForDuration: 0.3)
            passes += 1
        }
    }

    func testCardIsTheLastItemOfTheTranscript() {
        let app = launchDemo(environment: ["PI_TEST_COMPOSER": "many-options"])
        openThread(app, id: "demo-2")
        XCTAssertTrue(app.element("card-option-0").waitForExistence(timeout: 10))
        app.element("composer-field").tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        let transcript = app.scrollViews["transcript"]
        XCTAssertTrue(transcript.descendants(matching: .any)["card-heading"].exists)
        XCTAssertTrue(transcript.descendants(matching: .any)["card-option-9"].exists)
        XCTAssertFalse(app.element("composer").descendants(matching: .any)["card-heading"].exists)
        XCTAssertEqual(app.element("card-options").descendants(matching: .scrollView).count, 0)

        let last = app.element("card-option-9")
        let shown = NSPredicate(format: "isHittable == true")
        wait(for: [expectation(for: shown, evaluatedWith: last)], timeout: 2)
        XCTAssertTrue(transcript.frame.contains(last.frame))
        XCTAssertLessThanOrEqual(last.frame.maxY, app.element("composer").frame.minY)

        for position in 0..<10 {
            let option = app.element("card-option-\(position)")
            nudge(app, toReveal: option)
            XCTAssertTrue(option.isHittable, "option \(position) is reachable")
            XCTAssertGreaterThanOrEqual(option.frame.height, 43.5)
            XCTAssertTrue(app.keyboards.firstMatch.exists, "the keyboard stays open")
        }
        for _ in 0..<3 { flick(transcript, down: true) }
        XCTAssertFalse(last.isHittable, "scrolling up hides the card")
        var swipes = 0
        while !last.isHittable, swipes < 10 {
            flick(transcript, down: false)
            swipes += 1
        }
        XCTAssertTrue(last.isHittable, "scrolling down shows the card")

        let first = app.element("card-option-0")
        nudge(app, toReveal: first)
        var flicks = 0
        while first.frame.minY < 180, flicks < 10 {
            flick(transcript, down: true)
            flicks += 1
        }
        first.tap()
        let checked = NSPredicate(format: "value == 'checked'")
        wait(for: [expectation(for: checked, evaluatedWith: first)], timeout: 5)
    }

    func testLateCardShowsAtTheBottom() {
        let app = launchDemo(environment: ["PI_TEST_COMPOSER": "many-options,late-card"])
        openThread(app, id: "demo-2")
        XCTAssertFalse(app.staticTexts["card-heading"].exists)
        app.element("composer-field").tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        let last = app.element("card-option-9")
        XCTAssertTrue(last.waitForExistence(timeout: 10))
        wait(for: [expectation(for: NSPredicate(format: "isHittable == true"), evaluatedWith: last)], timeout: 2)
        XCTAssertTrue(app.element("transcript").frame.contains(last.frame))
        XCTAssertLessThanOrEqual(last.frame.maxY, app.element("composer").frame.minY)
        XCTAssertTrue(app.keyboards.firstMatch.exists)
    }

    func testReadOnlyThreadShowsTheCardInTheTranscript() {
        let app = launchDemo(environment: ["PI_TEST_COMPOSER": "read-only"])
        let row = app.element("thread-demo-2-title")
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.tap()
        let notice = app.element("read-only-notice")
        XCTAssertTrue(notice.waitForExistence(timeout: 10))
        XCTAssertEqual(
            notice.label, "Subagents are read-only. The Lead Agent coordinates with them as necessary.")
        XCTAssertFalse(app.element("composer-field").exists)
        let transcript = app.scrollViews["transcript"]
        XCTAssertTrue(transcript.descendants(matching: .any)["card-heading"].waitForExistence(timeout: 10))
        let option = transcript.descendants(matching: .any)["card-option-0"]
        XCTAssertTrue(option.exists)
        XCTAssertTrue(option.isHittable)
        XCTAssertLessThanOrEqual(option.frame.maxY, notice.frame.minY)
        option.tap()
        wait(for: [expectation(for: NSPredicate(format: "value == 'checked'"), evaluatedWith: option)], timeout: 5)
        let send = app.buttons["send"]
        XCTAssertTrue(send.exists)
        XCTAssertGreaterThanOrEqual(send.frame.minY, option.frame.maxY)
    }

    func testCardPendingSpinnerStaysInView() {
        let app = launchDemo(environment: ["PI_TEST_COMPOSER": "many-options,pending"])
        openThread(app, id: "demo-2")
        let spinner = app.element("card-pending")
        XCTAssertTrue(spinner.waitForExistence(timeout: 10))
        XCTAssertTrue(app.windows.firstMatch.frame.contains(spinner.frame), "the spinner is inside the window")
        XCTAssertTrue(app.element("transcript").frame.contains(spinner.frame), "the spinner is inside the transcript")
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
