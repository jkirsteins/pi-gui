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

    init(_ notifications: [(id: String, thread: String?)]) { self.notifications = notifications }

    func delivered() async -> [(id: String, thread: String?)] { notifications }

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

    /// The app's Info.plist: the built app next to the test runner, else the checked-in source file.
    private func appInfoPlist() throws -> [String: Any] {
        let built = Bundle(for: Self.self).bundleURL
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("Pi.app/Info.plist")
        let source = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("Pi/Info.plist")
        let url = FileManager.default.fileExists(atPath: built.path) ? built : source
        let data = try Data(contentsOf: url)
        return try XCTUnwrap(
            PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any])
    }

    func testBackgroundModeIsDeclaredAndDismissRemovesOnlyTheDoneThreads() async throws {
        let modes = try XCTUnwrap(appInfoPlist()["UIBackgroundModes"] as? [String])
        XCTAssertTrue(modes.contains("remote-notification"))

        let center = FakeDelivered(delivered)
        await NotificationSweeper(center: center).dismiss(done: ["w1:a", "w1:c"])
        XCTAssertEqual(center.removed, [["n1", "n3"]])
    }

    func testSweepKeepsWaitingThreadsAndRemovesTheRest() async {
        let center = FakeDelivered(delivered)
        let sweeper = NotificationSweeper(center: center)
        await sweeper.sweep(waiting: ["w1:b"])
        XCTAssertEqual(center.removed, [["n1", "n3"]])

        center.notifications = [("n2", "w1:b")]
        await sweeper.sweep(waiting: [])
        XCTAssertEqual(center.removed, [["n1", "n3"], ["n2"]])
    }
}
