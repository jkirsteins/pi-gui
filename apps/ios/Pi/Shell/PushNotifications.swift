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

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        // `Event` is not Sendable, so only the thread id crosses to the main actor.
        let userInfo = response.notification.request.content.userInfo
        guard let thread = userInfo["thread"] as? String else { return }
        await MainActor.run {
            if let event = PushRouting.tapEvent(userInfo: ["thread": thread]) { buffer.send(event) }
        }
    }

    @MainActor func attach(_ core: CoreShell) {
        buffer.attach { core.send($0) }
    }
}
