import CryptoKit
import Foundation
import ImageIO
import UIKit

/// The received part of one image; only the placeholder of that image watches it.
@MainActor
final class ImageProgress: ObservableObject {
    struct Part: Equatable {
        let received: Int
        let total: Int
    }

    @Published fileprivate(set) var part: Part?

    var fraction: Double? { part.map { Double($0.received) / Double($0.total) } }
}

/// The images the core hands over in pieces, one temporary file for each key.
@MainActor
final class ImageFiles {
    private let folder: URL
    private var progressByKey: [String: ImageProgress] = [:]
    private var written: Set<String> = []
    private var complete: Set<String> = []
    private var animated: Set<String> = []
    private let pictures: NSCache<NSString, UIImage> = {
        let cache = NSCache<NSString, UIImage>()
        cache.totalCostLimit = 64 * 1024 * 1024
        return cache
    }()

    /// Empties `folder`: nothing in it outlives the app.
    init(folder: URL = FileManager.default.temporaryDirectory.appending(path: "pi-images")) {
        self.folder = folder
        try? FileManager.default.removeItem(at: folder)
    }

    func progress(_ key: String) -> ImageProgress {
        if let progress = progressByKey[key] { return progress }
        let progress = ImageProgress()
        progressByKey[key] = progress
        return progress
    }

    /// Takes one piece, and tells whether it was the last one.
    func add(key: String, offset: Int, total: Int, bytes: Data) -> Bool {
        let url = location(key)
        complete.remove(key)
        animated.remove(key)
        pictures.removeObject(forKey: key as NSString)
        do {
            if offset == 0 {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                // A new file, so that a picture that still reads the old one is not changed under it.
                try? FileManager.default.removeItem(at: url)
                try bytes.write(to: url)
                written.insert(key)
            } else {
                let handle = try FileHandle(forWritingTo: url)
                defer { try? handle.close() }
                try handle.seekToEnd()
                try handle.write(contentsOf: bytes)
            }
        } catch {
            // iOS cleared the folder; the image is asked for again once the core has it as ready.
            progress(key).part = nil
            return false
        }
        let received = offset + bytes.count
        guard received >= total else {
            progress(key).part = ImageProgress.Part(received: received, total: total)
            return false
        }
        progress(key).part = nil
        complete.insert(key)
        if let source = CGImageSourceCreateWithURL(url as CFURL, nil), CGImageSourceGetCount(source) > 1 {
            animated.insert(key)
        }
        return true
    }

    /// The file of an image whose last piece has come.
    func file(_ key: String) -> URL? {
        guard complete.contains(key) else { return nil }
        let url = location(key)
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    func animatedFile(_ key: String) -> URL? {
        animated.contains(key) ? file(key) : nil
    }

    func picture(_ key: String) -> UIImage? {
        if let picture = pictures.object(forKey: key as NSString) { return picture }
        guard let url = file(key), let picture = UIImage(contentsOfFile: url.path) else { return nil }
        let bytes = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        pictures.setObject(picture, forKey: key as NSString, cost: bytes)
        return picture
    }

    /// Drops the images of the thread; project icons and composer images stay.
    func closeThread() {
        for key in written where ["att:", "file:", "mermaid:"].contains(where: key.hasPrefix) {
            try? FileManager.default.removeItem(at: location(key))
            written.remove(key)
            complete.remove(key)
            animated.remove(key)
            progressByKey.removeValue(forKey: key)
            pictures.removeObject(forKey: key as NSString)
        }
    }

    private func location(_ key: String) -> URL {
        let name = SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()
        return folder.appending(path: name)
    }
}
