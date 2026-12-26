import XCTest

extension DemoTests {
    func testQuietMarksShowOnRowsAndPills() {
        let app = launchDemo()
        let labels = [
            "demo-19": "Waiting for CI checks",
            "demo-20": "Waiting for CI checks in subthreads",
            "demo-21": "Sleeping in subthreads - wakes ",
            "demo-22": "Sleeping - wakes ",
        ]
        for id in ["demo-19", "demo-20", "demo-21", "demo-22"] {
            revealRow(app, id: id)
            let mark = app.element("thread-\(id)-mark")
            XCTAssertTrue(mark.waitForExistence(timeout: 10), "\(id) has a mark")
            XCTAssertTrue(mark.label.hasPrefix(labels[id] ?? "?"), "\(id): \(mark.label)")
            XCTAssertEqual(mark.frame.width, 11, accuracy: 0.5, id)
            XCTAssertEqual(mark.frame.height, 11, accuracy: 0.5, id)
        }
        XCTAssertEqual(app.element("thread-demo-19-mark").label, "Waiting for CI checks")
        XCTAssertEqual(app.element("thread-demo-20-mark").label, "Waiting for CI checks in subthreads")
        XCTAssertEqual(app.element("thread-demo-19-stage").label, "Merge")

        openThread(app, id: "demo-19")
        let lead = app.element("pill-demo-19")
        let babysitter = app.element("pill-demo-23")
        XCTAssertTrue(lead.waitForExistence(timeout: 10))
        XCTAssertTrue(babysitter.waitForExistence(timeout: 10))
        XCTAssertEqual(babysitter.label, "PR Babysitter")
        XCTAssertEqual(lead.value as? String, "ci-waiting")
        XCTAssertEqual(babysitter.value as? String, "ci-waiting")
        app.tapBack()

        openThread(app, id: "demo-21")
        let sleeper = app.element("pill-demo-24")
        XCTAssertTrue(sleeper.waitForExistence(timeout: 10))
        XCTAssertEqual(sleeper.label, "PR Babysitter")
        XCTAssertEqual(sleeper.value as? String, "sleeping")
        XCTAssertEqual(app.element("pill-demo-21").value as? String, "none")

        // From the last row, the first thread is above the screen, so opening it must scroll back up.
        app.tapBack()
        revealRow(app, id: "demo-12")
        let top = app.element("thread-demo-1-title")
        XCTAssertFalse(top.exists && top.isHittable, "demo-1 is off screen before its reveal")
        openThread(app, id: "demo-1")
    }
}
