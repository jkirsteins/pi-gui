import Foundation
import PiRemoteTypes
import UserNotifications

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

    /// The permission the app asks for: alert, sound and the icon badge.
    static let authorizationOptions: UNAuthorizationOptions = [.alert, .sound, .badge]

    /// A push that arrives in the foreground sets the badge and shows no banner, list entry or sound.
    static let foregroundPresentation: UNNotificationPresentationOptions = [.badge]

    /// The ids of delivered notifications that have a thread `keep` refuses. Notifications without a thread stay.
    static func idsToRemove(
        delivered: [(id: String, thread: String?)], keep: (String) -> Bool
    ) -> [String] {
        delivered.compactMap { entry in
            guard let thread = entry.thread, !keep(thread) else { return nil }
            return entry.id
        }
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

/// The delivered notifications in Notification Center, behind a protocol so a test can fake them.
@MainActor protocol DeliveredNotifications {
    func delivered() async -> [(id: String, thread: String?)]
    func remove(ids: [String])
}

/// Removes delivered notifications of threads that no longer wait.
@MainActor final class NotificationSweeper {
    private let center: DeliveredNotifications

    init(center: DeliveredNotifications) {
        self.center = center
    }

    /// Removes the notifications whose thread is in `done`.
    func dismiss(done: [String]) async {
        let done = Set(done)
        await remove(keeping: { !done.contains($0) })
    }

    /// Removes the notifications whose thread is not in `waiting`.
    func sweep(waiting: [String]) async {
        let waiting = Set(waiting)
        await remove(keeping: { waiting.contains($0) })
    }

    private func remove(keeping keep: (String) -> Bool) async {
        let ids = PushRouting.idsToRemove(delivered: await center.delivered(), keep: keep)
        if !ids.isEmpty { center.remove(ids: ids) }
    }
}
