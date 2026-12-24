import PiRemoteTypes
import UIKit
import UserNotifications

/// The real permission prompt and APNs registration.
@MainActor struct SystemPushCenter: PushCenter {
    func requestAuthorization() async -> Bool {
        (try? await UNUserNotificationCenter.current()
            .requestAuthorization(options: PushRouting.authorizationOptions)) ?? false
    }

    func registerForRemoteNotifications() {
        UIApplication.shared.registerForRemoteNotifications()
    }
}

/// Finishes one notification action once: reports to iOS and ends the background task.
@MainActor private final class ActionRun {
    private var task = UIBackgroundTaskIdentifier.invalid
    private var finished = false
    private let completionHandler: @MainActor () -> Void

    init(completionHandler: @escaping @MainActor () -> Void) {
        self.completionHandler = completionHandler
    }

    func begin() {
        task = UIApplication.shared.beginBackgroundTask(withName: "pi.answer") { [self] in
            MainActor.assumeIsolated { finish() }
        }
    }

    func finish() {
        guard !finished else { return }
        finished = true
        completionHandler()
        if task != .invalid { UIApplication.shared.endBackgroundTask(task) }
    }
}

/// The real Notification Center, matched on the `thread` of each delivered notification.
@MainActor struct SystemDeliveredNotifications: DeliveredNotifications {
    func delivered() async -> [(id: String, thread: String?)] {
        await UNUserNotificationCenter.current().deliveredNotifications().map {
            ($0.request.identifier, $0.request.content.userInfo["thread"] as? String)
        }
    }

    func remove(ids: [String]) {
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ids)
    }
}

/// Gets the APNs token, notification taps, quick answers and silent updates from iOS and passes them on.
/// A notification that arrives in the foreground only sets the badge: no banner and no sound.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    @MainActor private let buffer = PushEventBuffer()

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        attach(CoreShell.shared)
        CoreShell.shared.send(.start)
        #if DEBUG
            if let text = ProcessInfo.processInfo.environment["PI_TEST_QUICK_OPTIONS"],
                let options = try? JSONDecoder().decode([String].self, from: Data(text.utf8))
            {
                UserDefaults.standard.set(true, forKey: "pi.test.allowUnsealedQuick")
                NoticeOpener.register(NoticeOpener.category(for: options)) {}
            }
        #endif
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        buffer.send(PushRouting.tokenEvent(deviceToken))
    }

    // Not `async`: its thunk calls UIKit's completion handler off the main thread, which aborts the app.
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let request = response.notification.request
        let userInfo = request.content.userInfo
        if response.actionIdentifier == UNNotificationDefaultActionIdentifier {
            // `Event` is not Sendable, so only the thread id crosses to the main actor.
            if let thread = userInfo["thread"] as? String {
                Task { @MainActor in
                    if let event = PushRouting.tapEvent(userInfo: ["thread": thread]) { buffer.send(event) }
                }
            }
            completionHandler()
            return
        }
        let pairing = Keychain.load().map { Data($0) }
        #if DEBUG
            let allowUnsealed = UserDefaults.standard.bool(forKey: "pi.test.allowUnsealedQuick")
        #else
            let allowUnsealed = false
        #endif
        guard
            let quick = PushRouting.quickAnswer(
                actionIdentifier: response.actionIdentifier, content: request.content, pairing: pairing,
                allowUnsealed: allowUnsealed)
        else {
            completionHandler()
            return
        }
        let (requestId, title, thread) = (request.identifier, request.content.title, userInfo["thread"] as? String)
        nonisolated(unsafe) let finishIOS = completionHandler
        Task { @MainActor in
            let run = ActionRun { finishIOS() }
            run.begin()
            CoreShell.shared.answerFromNotification(
                id: requestId, thread: quick.thread, card: quick.card, option: quick.option
            ) { error in
                guard let error else {
                    run.finish()
                    return
                }
                let content = UNMutableNotificationContent()
                content.title = title
                content.body = "Could not answer \"\(quick.label)\": \(error)"
                content.sound = .default
                content.userInfo = thread.map { ["thread": $0] } ?? [:]
                let followUp = UNNotificationRequest(
                    identifier: "pi.followup.\(requestId)", content: content, trigger: nil)
                Task { @MainActor in
                    try? await UNUserNotificationCenter.current().add(followUp)
                    run.finish()
                }
            }
        }
    }

    // Not `async`, like the tap handler: the thunk of an async one calls UIKit's handler off the main thread.
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler(PushRouting.foregroundPresentation)
    }

    // A silent update with `done` thread ids: remove the notifications of those threads.
    nonisolated func application(
        _ application: UIApplication,
        didReceiveRemoteNotification userInfo: [AnyHashable: Any],
        fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
    ) {
        guard let done = userInfo["done"] as? [String] else {
            completionHandler(.noData)
            return
        }
        nonisolated(unsafe) let finish = completionHandler
        Task { @MainActor in
            await NotificationSweeper(center: SystemDeliveredNotifications()).dismiss(threads: done)
            finish(.newData)
        }
    }

    @MainActor func attach(_ core: CoreShell) {
        buffer.attach { core.send($0) }
    }
}
