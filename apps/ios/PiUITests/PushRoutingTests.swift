import PiRemoteTypes
import UserNotifications
import XCTest

@MainActor
private final class RecordingCenter: PushCenter {
    let grants: Bool
    var calls: [String] = []

    init(grants: Bool) { self.grants = grants }

    func requestAuthorization() async -> Bool {
        calls.append("request")
        return grants
    }

    func registerForRemoteNotifications() {
        calls.append("register")
    }
}

@MainActor
private final class FakeDelivered: DeliveredNotifications {
    var notifications: [(id: String, thread: String?)]
    var removed: [[String]] = []
    /// When true, `delivered()` waits until `release(_:)` and reports `lookupStarted`.
    var holdsLookup = false
    var lookupStarted = false
    private var held: CheckedContinuation<[(id: String, thread: String?)], Never>?

    init(_ notifications: [(id: String, thread: String?)]) { self.notifications = notifications }

    func delivered() async -> [(id: String, thread: String?)] {
        guard holdsLookup else { return notifications }
        return await withCheckedContinuation { continuation in
            held = continuation
            lookupStarted = true
        }
    }

    func release(_ result: [(id: String, thread: String?)]) {
        held?.resume(returning: result)
        held = nil
    }

    func remove(ids: [String]) { removed.append(ids) }
}

@MainActor
final class PushRoutingTests: XCTestCase {
    func testTokenAndTapBecomeCoreEventsInOrderAfterAttach() {
        let token = PushRouting.tokenEvent(Data([0x00, 0xAB, 0xFF, 0x10]))
        XCTAssertEqual(token, Event.pushToken(token: "00abff10"))
        let tap = PushRouting.tapEvent(userInfo: [
            "aps": ["alert": ["body": "A thread needs your attention."]], "thread": "w1:s1",
        ])
        XCTAssertEqual(tap, Event.notificationOpened(thread: "w1:s1"))
        XCTAssertNil(PushRouting.tapEvent(userInfo: ["aps": [:] as [String: Any]]))
        XCTAssertNil(PushRouting.tapEvent(userInfo: ["thread": 5]))

        let buffer = PushEventBuffer()
        var received: [Event] = []
        buffer.send(token)
        if let tap { buffer.send(tap) }
        XCTAssertEqual(received, [])
        buffer.attach { received.append($0) }
        let second = Event.notificationOpened(thread: "w2:s2")
        buffer.send(second)
        XCTAssertEqual(received, [token, Event.notificationOpened(thread: "w1:s1"), second])
    }

    func testPermissionIsAskedOnceWhenPairedAndRegistrationFollowsOnlyAYes() async {
        let granting = RecordingCenter(grants: true)
        let registrar = PushRegistrar(center: granting, environment: [:])
        await registrar.viewChanged(screen: .pairing(busy: false))
        XCTAssertEqual(granting.calls, [])
        await registrar.viewChanged(screen: .threads)
        XCTAssertEqual(granting.calls, ["request", "register"])
        await registrar.viewChanged(screen: .threads)
        XCTAssertEqual(granting.calls, ["request", "register"])

        let refusing = RecordingCenter(grants: false)
        await PushRegistrar(center: refusing, environment: [:])
            .viewChanged(screen: .threads)
        XCTAssertEqual(refusing.calls, ["request"])

        let seams = RecordingCenter(grants: true)
        await PushRegistrar(center: seams, environment: ["PI_TEST_SEAMS": "1"])
            .viewChanged(screen: .threads)
        XCTAssertEqual(seams.calls, [])
    }

    private struct SealedFixture: Decodable {
        let pairing: String
        let thread: String
        let sealed: String
    }

    private func fixture(_ name: String) throws -> SealedFixture {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: name, withExtension: "json"))
        return try JSONDecoder().decode(SealedFixture.self, from: Data(contentsOf: url))
    }

    func testQuickAnswerComesOnlyFromTheSealedNotice() throws {
        let quick = try fixture("sealed-quick-notice")
        let plain = try fixture("sealed-notice")
        let pairing = try XCTUnwrap(Data(base64Encoded: quick.pairing))
        let shown = ["Merge and archive", "Merge, keep open", "Not yet"]
        let forgedOptions = ["A", "B", "C"]
        let forged: [String: Any] = ["thread": "w9:x", "card": "forged", "options": forgedOptions]
        var changed = Array(quick.sealed)
        changed[40] = changed[40] == "A" ? "B" : "A"

        func content(
            title: String = "Fix login", body: String = "PR #21 is ready. Merge it?", options: [String] = shown,
            info: [AnyHashable: Any]
        ) -> UNNotificationContent {
            let result = UNMutableNotificationContent()
            result.title = title
            result.body = body
            result.categoryIdentifier = NoticeOpener.category(for: options).identifier
            result.userInfo = info
            return result
        }
        func answer(
            _ action: String, _ content: UNNotificationContent, _ pairing: Data?, _ unsealed: Bool = false
        ) -> QuickAnswer? {
            PushRouting.quickAnswer(
                actionIdentifier: action, content: content, pairing: pairing, allowUnsealed: unsealed)
        }
        let sealedInfo: [AnyHashable: Any] = ["thread": quick.thread, "sealed": quick.sealed]
        let matching = content(info: sealedInfo)

        let expected = QuickAnswer(thread: "w1:l", card: "r1", option: 1, label: "Merge, keep open")
        XCTAssertEqual(answer("pi.option.1", matching, pairing), expected)
        XCTAssertEqual(
            answer("pi.option.1", content(info: sealedInfo.merging(["quick": forged]) { $1 }), pairing), expected)

        let plainOnly = content(options: forgedOptions, info: ["thread": "w1:f", "quick": forged])
        XCTAssertNil(answer("pi.option.1", plainOnly, pairing))
        let tampered = content(info: ["thread": quick.thread, "sealed": String(changed)])
        XCTAssertNil(answer("pi.option.1", tampered, pairing))
        XCTAssertNil(answer("pi.option.1", content(info: ["thread": plain.thread, "sealed": plain.sealed]), pairing))
        XCTAssertNil(answer("pi.option.1", matching, nil))
        XCTAssertNil(answer("pi.option.1", content(options: shown.reversed(), info: sealedInfo), pairing))
        XCTAssertNil(answer("pi.option.1", content(title: "Alpha", info: sealedInfo), pairing))
        XCTAssertNil(answer("pi.option.1", content(body: "Do not merge?", info: sealedInfo), pairing))
        XCTAssertNil(answer("pi.option.3", matching, pairing))

        XCTAssertEqual(
            answer("pi.option.1", plainOnly, pairing, true),
            QuickAnswer(thread: "w9:x", card: "forged", option: 1, label: "B"))
        let yesNo = content(options: ["Yes", "No"], info: ["thread": "w1:f", "quick": forged])
        XCTAssertNil(answer("pi.option.1", yesNo, pairing, true))
        XCTAssertNil(answer("pi.option.1", tampered, pairing, true))
        let both = content(options: forgedOptions, info: tampered.userInfo.merging(["quick": forged]) { $1 })
        XCTAssertNil(answer("pi.option.1", both, pairing, true))
    }

    func testOnlyANotificationTapOpensTheThreadsTab() throws {
        XCTAssertTrue(PushRouting.opensThread(try XCTUnwrap(PushRouting.tapEvent(userInfo: ["thread": "w1:s1"]))))
        XCTAssertFalse(PushRouting.opensThread(PushRouting.tokenEvent(Data([0, 1]))))
        XCTAssertFalse(PushRouting.opensThread(.foreground))
    }

    func testPermissionIncludesTheBadgeAndAForegroundPushOnlySetsTheBadge() {
        XCTAssertEqual(PushRouting.authorizationOptions, [.alert, .sound, .badge])
        XCTAssertEqual(PushRouting.foregroundPresentation, [.badge])
    }

    private var delivered: [(id: String, thread: String?)] {
        [("n1", "w1:a"), ("n2", "w1:b"), ("n3", "w1:a"), ("n4", nil)]
    }

    func testDismissRemovesOnlyTheListedThreads() async {
        let center = FakeDelivered(delivered)
        await NotificationSweeper(center: center).dismiss(threads: ["w1:a", "w1:c"])
        XCTAssertEqual(center.removed, [["n1", "n3"]])
    }

    func testCancelledDismissRemovesNothing() async throws {
        let center = FakeDelivered([])
        center.holdsLookup = true
        let sweeper = NotificationSweeper(center: center)
        let task = Task { await sweeper.dismiss(threads: ["w1:a"]) }
        while !center.lookupStarted { await Task.yield() }
        task.cancel()
        center.release([("n1", "w1:a")])
        await task.value
        XCTAssertEqual(center.removed, [])
    }
}
