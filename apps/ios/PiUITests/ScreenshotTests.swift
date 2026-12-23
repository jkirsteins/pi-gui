import XCTest

@MainActor
final class ScreenshotTests: XCTestCase {
    func testCaptureScreens() throws {
        guard let folder = ProcessInfo.processInfo.environment["PI_SCREENSHOT_DIR"], !folder.isEmpty else {
            throw XCTSkip("PI_SCREENSHOT_DIR is not set")
        }
        let appearance = ProcessInfo.processInfo.environment["PI_LAYOUT_APPEARANCE"] ?? "light"
        try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
        walkScreens { app, name, _, _ in
            let width = Int(app.windows.element(boundBy: 0).frame.width)
            let file = name == "thread-card" ? "thread" : name
            let path = "\(folder)/\(width)-\(appearance)-\(file).png"
            do {
                try XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: path))
            } catch {
                XCTFail("\(path): \(error)")
            }
        }
    }
}
