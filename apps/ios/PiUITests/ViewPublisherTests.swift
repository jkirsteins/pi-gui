import XCTest

private final class DecodeLog: @unchecked Sendable {
    private let lock = NSLock()
    private var calls: [(value: UInt8, main: Bool)] = []

    func record(_ value: UInt8, main: Bool) {
        lock.lock()
        defer { lock.unlock() }
        calls.append((value, main))
    }

    func main(of value: UInt8) -> [Bool] {
        lock.lock()
        defer { lock.unlock() }
        return calls.filter { $0.value == value }.map(\.main)
    }

    func mainResolves() -> Int {
        lock.lock()
        defer { lock.unlock() }
        return calls.filter { $0.value != 52 && $0.main }.count
    }
}

private func isMainThread() -> Bool { Thread.isMainThread }

@MainActor
final class ViewPublisherTests: XCTestCase {
    func testViewsDecodeOffTheMainThreadAndANewerViewAlwaysWins() async throws {
        let log = DecodeLog()
        var applied: [Int] = []
        let publisher = ViewPublisher<Int>(
            decode: { bytes in
                log.record(bytes[0], main: isMainThread())
                Thread.sleep(forTimeInterval: Double.random(in: 0...0.003))
                return Int(bytes[0])
            },
            apply: { applied.append($0) }
        )
        for value in 0..<50 {
            publisher.publish([UInt8(value)], origin: .resolve)
        }
        let first = Date()
        while applied.last != 49, Date().timeIntervalSince(first) < 10 {
            try await Task.sleep(for: .milliseconds(10))
        }
        let firstRun = applied
        publisher.publish([50], origin: .resolve)
        publisher.publish([51], origin: .resolve)
        publisher.publish([52], origin: .send)
        try await Task.sleep(for: .milliseconds(200))

        XCTAssertEqual(firstRun.last, 49)
        XCTAssertEqual(log.mainResolves(), 0, "no .resolve decode ran on the main thread")
        XCTAssertEqual(log.main(of: 52), [true], "the .send decode ran on the main thread")
        XCTAssertEqual(applied, applied.sorted(), "the applied values rise")
        XCTAssertEqual(Set(applied).count, applied.count, "no value applies twice")
        XCTAssertEqual(applied.last, 52)
    }
}
