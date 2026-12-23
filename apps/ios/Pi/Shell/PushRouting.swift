import Foundation
import PiRemoteTypes

/// Maps APNs tokens, notification taps and the view to push decisions. Pure, so tests compile it.
enum PushRouting {
    /// `.pushToken(token:)` with the device token as lowercase hex, two digits per byte.
    static func tokenEvent(_ token: Data) -> Event {
        .pushToken(token: token.map { String(format: "%02x", $0) }.joined())
    }

    /// `.notificationOpened(thread:)` for a user info whose `thread` is a string, else nil.
    static func tapEvent(userInfo: [AnyHashable: Any]) -> Event? {
        guard let thread = userInfo["thread"] as? String else { return nil }
        return .notificationOpened(thread: thread)
    }

    /// True on the thread list with a connection other than `.demo`, unless PI_TEST_SEAMS is "1".
    static func shouldAskPermission(
        screen: ScreenView, connection: ConnectionView, environment: [String: String]
    ) -> Bool {
        guard environment["PI_TEST_SEAMS"] != "1" else { return false }
        return screen == .threads && connection != .demo
    }
}

/// Holds events until a sink is attached, then passes each on in order.
@MainActor final class PushEventBuffer {
    private var held: [Event] = []
    private var sink: ((Event) -> Void)?

    func send(_ event: Event) {
        if let sink {
            sink(event)
        } else {
            held.append(event)
        }
    }

    func attach(_ sink: @escaping (Event) -> Void) {
        self.sink = sink
        let events = held
        held.removeAll()
        for event in events { sink(event) }
    }
}

/// The two system calls, behind a protocol so a test can record them.
@MainActor protocol PushCenter {
    func requestAuthorization() async -> Bool
    func registerForRemoteNotifications()
}

/// Asks once per launch when `shouldAskPermission` first holds; registers only after a yes.
@MainActor final class PushRegistrar {
    private let center: PushCenter
    private let environment: [String: String]
    private var asked = false

    init(center: PushCenter, environment: [String: String]) {
        self.center = center
        self.environment = environment
    }

    func viewChanged(screen: ScreenView, connection: ConnectionView) async {
        guard !asked,
            PushRouting.shouldAskPermission(screen: screen, connection: connection, environment: environment)
        else { return }
        asked = true
        if await center.requestAuthorization() {
            center.registerForRemoteNotifications()
        }
    }
}
