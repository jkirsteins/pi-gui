import ImageIO
import UIKit
import UniformTypeIdentifiers
import XCTest

final class AttachmentReaderTests: XCTestCase {
    private func render(_ type: UTType, width: Int, height: Int) throws -> Data {
        let context = try XCTUnwrap(
            CGContext(
                data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
        context.setFillColor(UIColor.red.cgColor)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        let image = try XCTUnwrap(context.makeImage())
        let output = NSMutableData()
        let destination = try XCTUnwrap(
            CGImageDestinationCreateWithData(output, type.identifier as CFString, 1, nil))
        CGImageDestinationAddImage(destination, image, nil)
        XCTAssertTrue(CGImageDestinationFinalize(destination), "\(type.identifier) encodes")
        return output as Data
    }

    private func size(of data: Data) throws -> (Int, Int) {
        let source = try XCTUnwrap(CGImageSourceCreateWithData(data as CFData, nil))
        let image = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, nil))
        return (image.width, image.height)
    }

    private func isJPEG(_ data: Data) -> Bool {
        Array(data.prefix(3)) == [0xFF, 0xD8, 0xFF]
    }

    func testPicksBecomeAttachmentsTheDesktopAccepts() throws {
        let png = try render(.png, width: 4, height: 3)
        let jpeg = try render(.jpeg, width: 4, height: 3)
        let gif = try render(.gif, width: 4, height: 3)
        let webp = Data("RIFF".utf8) + Data([0, 0, 0, 0]) + Data("WEBP".utf8)
        for (data, name) in [(png, "a.png"), (jpeg, "b.jpg"), (gif, "c.gif"), (webp, "d.webp")] {
            XCTAssertEqual(
                AttachmentReader.image(data: data, name: name),
                PickedAttachment(kind: .image, name: name, bytes: data), name)
        }

        let heic = try render(.heic, width: 8, height: 6)
        let converted = try XCTUnwrap(AttachmentReader.image(data: heic, name: "IMG_1.HEIC"))
        XCTAssertEqual(converted.kind, .image)
        XCTAssertEqual(converted.name, "IMG_1.jpg")
        XCTAssertTrue(isJPEG(converted.bytes))
        let dimensions = try size(of: converted.bytes)
        XCTAssertEqual(dimensions.0, 8)
        XCTAssertEqual(dimensions.1, 6)

        XCTAssertNil(AttachmentReader.image(data: Data("not an image".utf8), name: "x.png"))

        let shot = UIGraphicsImageRenderer(size: CGSize(width: 4, height: 3)).image { context in
            UIColor.blue.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 4, height: 3))
        }
        let camera = try XCTUnwrap(AttachmentReader.cameraShot(shot))
        XCTAssertEqual(camera.kind, .image)
        XCTAssertEqual(camera.name, "Photo.jpg")
        XCTAssertTrue(isJPEG(camera.bytes))

        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let notes = folder.appendingPathComponent("notes.txt")
        let big = folder.appendingPathComponent("big.bin")
        let shotFile = folder.appendingPathComponent("shot.heic")
        let ten = Data("0123456789".utf8)
        try ten.write(to: notes)
        try Data(repeating: 7, count: 26_214_500).write(to: big)
        try heic.write(to: shotFile)

        let text = try AttachmentReader.file(at: notes)
        XCTAssertEqual(text, PickedAttachment(kind: .file, name: "notes.txt", bytes: ten))
        let large = try AttachmentReader.file(at: big)
        XCTAssertEqual(large.kind, .file)
        XCTAssertEqual(large.name, "big.bin")
        XCTAssertEqual(large.bytes.count, 26_214_401)
        let image = try AttachmentReader.file(at: shotFile)
        XCTAssertEqual(image.kind, .image)
        XCTAssertEqual(image.name, "shot.jpg")
        XCTAssertTrue(isJPEG(image.bytes))
    }
}
