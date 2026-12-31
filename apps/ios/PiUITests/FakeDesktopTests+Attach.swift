import XCTest

// For every wait on Apple's picker processes. iOS can take long to start one: on a Mac with a load of 400 to
// 900 the first photo took 73 s and a picker up to 31 s. A passing run does not wait longer for the higher limit.
private let pickerTimeout: TimeInterval = 120

extension FakeDesktopTests {
    func testARecentPhotoAttachesToANewThread() throws {
        let app = try launchOnline()
        app.tabBars.buttons["New thread"].tap()
        let attach = app.buttons["new-thread-attach"]
        XCTAssertTrue(attach.waitForExistence(timeout: 10), "the + button shows")
        attach.tap()
        let photo = firstRecentPhoto(app)
        assertNoPermissionQuestion()
        let library = app.buttons["Photo Library"]
        let file = app.buttons["Choose File"]
        XCTAssertTrue(library.exists && file.exists, "the options show")
        XCTAssertLessThanOrEqual(photo.frame.maxY, library.frame.minY, "the photo is above Photo Library")
        XCTAssertLessThanOrEqual(library.frame.maxY, file.frame.minY, "Photo Library is above Choose File")
        photo.tap()
        XCTAssertTrue(library.waitForNonExistence(timeout: pickerTimeout), "the panel closes")
        waitForImageAttachments(app, 1)
        assertNoPermissionQuestion()
    }

    func testARecentPhotoAttachesInAThreadTwice() throws {
        let app = try launchOnline()
        app.element("thread-idle-1").tap()
        let field = app.element("composer-field")
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 10), "the keyboard shows")
        for count in 1...2 {
            app.buttons["composer-attach"].tap()
            firstRecentPhoto(app).tap()
            let library = app.buttons["Photo Library"]
            XCTAssertTrue(library.waitForNonExistence(timeout: pickerTimeout), "the panel closes")
            waitForImageAttachments(app, count)
        }
    }

    func testTheAttachOptionsOpenTheirPickers() throws {
        let app = try launchOnline()
        app.tabBars.buttons["New thread"].tap()
        let attach = app.buttons["new-thread-attach"]
        XCTAssertTrue(attach.waitForExistence(timeout: 10), "the + button shows")
        attach.tap()
        // Waits for the row, so that its notice of iOS does not cover the options.
        _ = firstRecentPhoto(app)
        app.buttons["Photo Library"].tap()
        let picker = app.element("photos_layout")
        XCTAssertTrue(picker.waitForExistence(timeout: pickerTimeout), "the photo picker opens")
        XCTAssertFalse(app.element("recent-photos").exists, "the panel is closed")
        // The sheet behind the picker has its own Cancel.
        let close = app.navigationBars["Photos"].buttons["Cancel"]
        XCTAssertTrue(close.waitForExistence(timeout: pickerTimeout), "the picker can be closed")
        close.tap()
        XCTAssertTrue(picker.waitForNonExistence(timeout: pickerTimeout), "the photo picker closes")
        attach.tap()
        app.buttons["Choose File"].tap()
        let files = app.navigationBars["FullDocumentManagerViewControllerNavigationBar"]
        XCTAssertTrue(files.waitForExistence(timeout: pickerTimeout), "the file picker opens")
    }

    private func firstRecentPhoto(_ app: XCUIApplication) -> XCUIElement {
        let row = app.element("recent-photos")
        let photo = row.images.matching(
            NSPredicate(format: "label BEGINSWITH 'Photo, ' OR label BEGINSWITH 'Screenshot, '")
        ).firstMatch
        XCTAssertTrue(photo.waitForExistence(timeout: pickerTimeout), "the row shows a photo")
        // iOS shows its own notice over the row once per install; a photo does nothing until it is closed.
        let accept = row.buttons["OK"]
        if accept.waitForExistence(timeout: 4) {
            accept.tap()
            XCTAssertTrue(accept.waitForNonExistence(timeout: pickerTimeout), "the notice closes")
        }
        return photo
    }

    private func waitForImageAttachments(_ app: XCUIApplication, _ count: Int) {
        let attachments = app.descendants(matching: .any).matching(
            NSPredicate(
                format: "identifier BEGINSWITH 'attachment-' AND NOT identifier BEGINSWITH 'attachment-remove-'"))
        let end = Date().addingTimeInterval(pickerTimeout)
        while Date() < end, attachments.count != count { Thread.sleep(forTimeInterval: 0.25) }
        XCTAssertEqual(attachments.count, count, "image attachments")
    }

    private func assertNoPermissionQuestion() {
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        XCTAssertEqual(system.alerts.count, 0, "the system asks nothing")
    }
}
