import Foundation
import ImageIO
import UIKit
import UniformTypeIdentifiers

enum PickedKind: Equatable, Sendable { case image, file }

struct PickedAttachment: Equatable, Sendable {
    let kind: PickedKind
    let name: String
    let bytes: Data
}

/// Turns what the user picks into attachments the desktop accepts.
enum AttachmentReader {
    static let maxFileBytes = 26_214_400
    private static let jpegQuality = 0.9

    /// A PNG, JPEG, GIF or WebP keeps its bytes and name; any other image becomes a JPEG.
    static func image(data: Data, name: String) -> PickedAttachment? {
        if hasKnownSignature(data) {
            return PickedAttachment(kind: .image, name: name, bytes: data)
        }
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
            CGImageSourceGetCount(source) > 0,
            let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else { return nil }
        let output = NSMutableData()
        guard
            let destination = CGImageDestinationCreateWithData(
                output, UTType.jpeg.identifier as CFString, 1, nil)
        else { return nil }
        let options = [kCGImageDestinationLossyCompressionQuality: jpegQuality] as CFDictionary
        CGImageDestinationAddImage(destination, image, options)
        guard CGImageDestinationFinalize(destination) else { return nil }
        let renamed = (name as NSString).deletingPathExtension + ".jpg"
        return PickedAttachment(kind: .image, name: renamed, bytes: output as Data)
    }

    /// A camera shot as a JPEG that keeps its orientation.
    static func cameraShot(_ image: UIImage) -> PickedAttachment? {
        guard let bytes = image.jpegData(compressionQuality: jpegQuality) else { return nil }
        return PickedAttachment(kind: .image, name: "Photo.jpg", bytes: bytes)
    }

    /// Reads a file up to the limit and one byte, so the core can refuse a larger one.
    static func file(at url: URL) throws -> PickedAttachment {
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        let bytes = try handle.read(upToCount: maxFileBytes + 1) ?? Data()
        let name = url.lastPathComponent
        if UTType(filenameExtension: url.pathExtension)?.conforms(to: .image) == true,
            let picked = image(data: bytes, name: name)
        {
            return picked
        }
        return PickedAttachment(kind: .file, name: name, bytes: bytes)
    }

    private static func hasKnownSignature(_ data: Data) -> Bool {
        let head = [UInt8](data.prefix(12))
        func starts(_ signature: [UInt8], at offset: Int = 0) -> Bool {
            head.count >= offset + signature.count && Array(head[offset..<offset + signature.count]) == signature
        }
        return starts([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
            || starts([0xFF, 0xD8, 0xFF])
            || starts(Array("GIF87a".utf8))
            || starts(Array("GIF89a".utf8))
            || (starts(Array("RIFF".utf8)) && starts(Array("WEBP".utf8), at: 8))
    }
}
