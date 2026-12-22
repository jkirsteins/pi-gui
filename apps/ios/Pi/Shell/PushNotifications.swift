import PiRemoteTypes
import UIKit
import UserNotifications

/// The real permission prompt and APNs registration.
@MainActor struct SystemPushCenter: PushCenter {
    func requestAuthorization() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false
    }

    func registerForRemoteNotifications() {
        UIApplication.shared.registerForRemoteNotifications()
    }
}

/// Gets the APNs token and notification taps from iOS and passes them to the core.
/// No `willPresent`: a notification that arrives while the app is in the foreground is not shown.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    @MainActor private let buffer = PushEventBuffer()

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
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
        // `Event` is not Sendable, so only the thread id crosses to the main actor.
        if let thread = response.notification.request.content.userInfo["thread"] as? String {
            Task { @MainActor in
                if let event = PushRouting.tapEvent(userInfo: ["thread": thread]) { buffer.send(event) }
            }
        }
        completionHandler()
    }

    @MainActor func attach(_ core: CoreShell) {
        buffer.attach { core.send($0) }
    }
}
