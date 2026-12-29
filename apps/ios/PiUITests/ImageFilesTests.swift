import UIKit
import XCTest

@MainActor
final class ImageFilesTests: XCTestCase {
    func testPiecesBecomeAFileAndAProgressValue() throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: "image-files-test")
        let files = ImageFiles(folder: folder)
        let key = "file:/tmp/a.png"
        // Bytes after a PNG's end are ignored, so the picture can have any size.
        var png = UIGraphicsImageRenderer(size: CGSize(width: 8, height: 8)).pngData { context in
            context.fill(CGRect(x: 0, y: 0, width: 4, height: 4))
        }
        png.append(Data(count: 100_000 - png.count))

        func add(_ range: Range<Int>) -> Bool {
            files.add(key: key, offset: range.lowerBound, total: png.count, bytes: png.subdata(in: range))
        }
        XCTAssertFalse(add(0..<48_000))
        XCTAssertEqual(files.progress(key).fraction, 0.48)
        XCTAssertNil(files.picture(key))
        XCTAssertFalse(add(48_000..<96_000))
        XCTAssertEqual(files.progress(key).fraction, 0.96)
        XCTAssertFalse(add(0..<48_000))
        XCTAssertEqual(files.progress(key).fraction, 0.48)
        XCTAssertNil(files.picture(key))
        XCTAssertTrue(add(48_000..<100_000))
        XCTAssertNil(files.progress(key).fraction)
        let file = try XCTUnwrap(files.file(key))
        XCTAssertEqual(try Data(contentsOf: file), png)
        XCTAssertNotNil(files.picture(key))

        files.closeThread()
        XCTAssertFalse(FileManager.default.fileExists(atPath: file.path))
        XCTAssertNil(files.picture(key))
    }
}
