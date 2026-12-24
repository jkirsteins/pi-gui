import PiRemoteTypes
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
        let tap = PushRouting.tapEvent(userInfo: ["aps": ["alert": ["title": "pi-gui"]], "thread": "w1:s1"])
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
        await registrar.viewChanged(screen: .pairing(busy: false), connection: .unpaired)
        await registrar.viewChanged(screen: .threads, connection: .demo)
        XCTAssertEqual(granting.calls, [])
        await registrar.viewChanged(screen: .threads, connection: .online)
        XCTAssertEqual(granting.calls, ["request", "register"])
        await registrar.viewChanged(screen: .threads, connection: .online)
        XCTAssertEqual(granting.calls, ["request", "register"])

        let refusing = RecordingCenter(grants: false)
        await PushRegistrar(center: refusing, environment: [:])
            .viewChanged(screen: .threads, connection: .online)
        XCTAssertEqual(refusing.calls, ["request"])

        let seams = RecordingCenter(grants: true)
        await PushRegistrar(center: seams, environment: ["PI_TEST_SEAMS": "1"])
            .viewChanged(screen: .threads, connection: .online)
        XCTAssertEqual(seams.calls, [])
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
