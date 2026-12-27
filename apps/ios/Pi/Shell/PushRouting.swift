import Foundation
import PiRemoteTypes
import UserNotifications

/// The card and option a quick-answer action chose, with the option's title.
struct QuickAnswer: Equatable, Sendable {
    let thread: String
    let card: String
    let option: UInt32
    let label: String
}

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

    /// Whether the event is a notification tap that opens a thread.
    static func opensThread(_ event: Event) -> Bool {
        if case .notificationOpened = event { return true }
        return false
    }

    /// The card and option of a quick-answer action (`pi.option.<n>`), with the option's title, else nil.
    /// The card comes only from the sealed notice; a plain `quick` counts only with `allowUnsealed` and no `sealed`.
    static func quickAnswer(
        actionIdentifier: String, content: UNNotificationContent, pairing: Data?, allowUnsealed: Bool
    ) -> QuickAnswer? {
        let prefix = "pi.option."
        guard actionIdentifier.hasPrefix(prefix),
            let option = UInt32(actionIdentifier.dropFirst(prefix.count)),
            let card = cardOf(content: content, pairing: pairing, allowUnsealed: allowUnsealed),
            Int(option) < card.options.count
        else { return nil }
        return QuickAnswer(thread: card.thread, card: card.card, option: option, label: card.options[Int(option)])
    }

    private static func cardOf(
        content: UNNotificationContent, pairing: Data?, allowUnsealed: Bool
    ) -> NoticeOpener.Quick? {
        if let sealed = NoticeOpener.quick(content: content, pairing: pairing) { return sealed }
        let userInfo = content.userInfo
        guard allowUnsealed, userInfo["sealed"] == nil,
            let quick = userInfo["quick"] as? [String: Any],
            let thread = quick["thread"] as? String,
            let card = quick["card"] as? String,
            let options = quick["options"] as? [String],
            content.categoryIdentifier == NoticeOpener.category(for: options).identifier
        else { return nil }
        return NoticeOpener.Quick(thread: thread, card: card, options: options)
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

    /// True on the thread list, unless PI_TEST_SEAMS is "1".
    static func shouldAskPermission(screen: ScreenView, environment: [String: String]) -> Bool {
        guard environment["PI_TEST_SEAMS"] != "1" else { return false }
        return screen == .threads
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

    func viewChanged(screen: ScreenView) async {
        guard !asked,
            PushRouting.shouldAskPermission(screen: screen, environment: environment)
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

    /// Removes the notifications whose thread is in `threads`. A cancelled call removes nothing.
    func dismiss(threads: [String]) async {
        let threads = Set(threads)
        let delivered = await center.delivered()
        if Task.isCancelled { return }
        let ids = PushRouting.idsToRemove(delivered: delivered, keep: { !threads.contains($0) })
        if !ids.isEmpty { center.remove(ids: ids) }
    }
}
