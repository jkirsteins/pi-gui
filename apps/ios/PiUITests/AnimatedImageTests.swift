import ImageIO
import UIKit
import UniformTypeIdentifiers
import XCTest

@MainActor
final class AnimatedImageTests: XCTestCase {
    func testALargeGifPlaysInLittleMemory() async throws {
        let file = try makeGif(frames: 60, width: 1200, height: 900)
        defer { try? FileManager.default.removeItem(at: file) }
        try await Task.sleep(for: .seconds(1))

        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let window = UIWindow(windowScene: scene)
        let before = footprint()
        let view = AnimatedImageView(frame: window.bounds)
        window.addSubview(view)
        window.isHidden = false
        view.play(file, animates: true)
        var peak = before
        for _ in 0..<30 {
            try await Task.sleep(for: .milliseconds(100))
            peak = max(peak, footprint())
        }
        XCTAssertGreaterThanOrEqual(view.shownFrames.count, 5)
        XCTAssertLessThan(peak - before, 80_000_000)
    }

    private func makeGif(frames: Int, width: Int, height: Int) throws -> URL {
        let file = FileManager.default.temporaryDirectory.appending(path: "large.gif")
        let destination = try XCTUnwrap(
            CGImageDestinationCreateWithURL(file as CFURL, UTType.gif.identifier as CFString, frames, nil))
        let delay = [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFDelayTime: 0.05]] as CFDictionary
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: width, height: height), format: format)
        for index in 0..<frames {
            try autoreleasepool {
                let frame = renderer.image { context in
                    UIColor(hue: CGFloat(index) / CGFloat(frames), saturation: 1, brightness: 1, alpha: 1).setFill()
                    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
                    UIColor.black.setFill()
                    context.fill(CGRect(x: index * 10, y: index * 8, width: 200, height: 200))
                }
                CGImageDestinationAddImage(destination, try XCTUnwrap(frame.cgImage), delay)
            }
        }
        XCTAssertTrue(CGImageDestinationFinalize(destination))
        return file
    }

    private func footprint() -> Int {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
        let result = withUnsafeMutablePointer(to: &info) { pointer in
            pointer.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
            }
        }
        XCTAssertEqual(result, KERN_SUCCESS)
        return Int(info.phys_footprint)
    }
}
