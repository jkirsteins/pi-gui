import SwiftUI
import UIKit

class AppDelegate: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        application.registerForRemoteNotifications()
        return true
    }

    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        print("APNS_DEVICE_TOKEN=\(hex)")
        fflush(stdout)
    }

    func application(
        _ application: UIApplication,
        didFailToRegisterForRemoteNotificationsWithError error: Error
    ) {
        print("APNS_REGISTER_FAILED=\(error)")
        fflush(stdout)
    }
}

@main
struct SpikeApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var delegate
    @StateObject private var core = Core()

    init() {
        if CommandLine.arguments.contains("--spike-exit") {
            let spikeCore = Core()
            spikeCore.update(.increment)
            print("CRUX_SPIKE_VIEW=\(spikeCore.currentCount())")
            fflush(stdout)
            exit(0)
        }
    }

    var body: some Scene {
        WindowGroup {
            Text(core.view.count)
        }
    }
}
