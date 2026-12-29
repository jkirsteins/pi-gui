import PiRemoteTypes
import SwiftUI
import UserNotifications

/// The Settings tab: the connection, notifications, unpair and the About footer.
struct SettingsView: View {
    @ObservedObject var core: CoreShell
    let banner: BannerView
    @Environment(\.scenePhase) private var scenePhase
    @State private var notifications = "Not asked yet"
    @State private var confirmUnpair = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.Space.lg) {
                    SettingsRow(
                        name: "connection", title: "Connection",
                        caption: "How this phone reaches the desktop app on your Mac."
                    ) {
                        HStack(spacing: Theme.Space.sm) {
                            Circle().fill(toneColor).frame(width: 10, height: 10)
                                .accessibilityHidden(true)
                            Text(verbatim: banner.title)
                                .font(Theme.Font.body)
                                .foregroundStyle(Theme.Palette.textStrong)
                                .accessibilityIdentifier("settings-connection")
                        }
                    }
                    Divider()
                    SettingsRow(
                        name: "notifications", title: "Notifications", caption: "Alerts when a thread needs you."
                    ) {
                        VStack(alignment: .trailing, spacing: Theme.Space.sm) {
                            Text(verbatim: notifications)
                                .font(Theme.Font.body)
                                .foregroundStyle(Theme.Palette.textStrong)
                                .accessibilityIdentifier("settings-notifications")
                            Button("Open Settings") {
                                if let url = URL(string: UIApplication.openSettingsURLString) {
                                    UIApplication.shared.open(url)
                                }
                            }
                            .buttonStyle(.glass)
                            .minTouchTarget()
                            .accessibilityIdentifier("settings-open-ios-settings")
                        }
                    }
                    Divider()
                    SettingsRow(
                        name: "unpair", title: "Unpair this phone",
                        caption: "Forget this Mac. You need a new code from the desktop app to pair again."
                    ) {
                        Button("Unpair", role: .destructive) { confirmUnpair = true }
                            .buttonStyle(.glass)
                            .tint(Theme.Palette.error)
                            .minTouchTarget()
                            .accessibilityIdentifier("settings-unpair")
                    }
                    Divider()
                    about
                }
                .padding(Theme.Space.lg)
            }
            .background(Theme.Palette.main)
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.large)
            .alert("Unpair this phone?", isPresented: $confirmUnpair) {
                Button("Unpair", role: .destructive) { core.send(.unpair) }
                Button("Cancel", role: .cancel) {}
            }
        }
        .task { await readNotifications() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await readNotifications() } }
        }
    }

    private var about: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            aboutRow("Version", info("CFBundleShortVersionString"), id: "settings-version")
            aboutRow("Build", info("CFBundleVersion"), id: "settings-build")
            aboutRow("Git", info("PiGitCommit"), id: "settings-git")
            aboutRow("Protocol", protocolText, id: "settings-protocol")
        }
        .font(Theme.Font.meta)
    }

    private func aboutRow(_ label: String, _ value: String, id: String) -> some View {
        HStack {
            Text(verbatim: label).foregroundStyle(Theme.Palette.muted)
            Spacer()
            Text(verbatim: value)
                .foregroundStyle(Theme.Palette.mutedStrong)
                .accessibilityIdentifier(id)
        }
    }

    private func info(_ key: String) -> String {
        let value = Bundle.main.object(forInfoDictionaryKey: key) as? String ?? ""
        return value.isEmpty ? "unknown" : value
    }

    private var protocolText: String {
        let range = core.view.protocolVersions
        let text = "\(range.min) to \(range.max)"
        return core.view.sessionVersion.map { "\(text), session \($0)" } ?? text
    }

    private var toneColor: Color {
        switch banner.tone {
        case .good: Theme.Palette.success
        case .warning: Theme.Palette.warning
        case .error: Theme.Palette.error
        case .neutral: Theme.Palette.muted
        }
    }

    private func readNotifications() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        notifications =
            switch settings.authorizationStatus {
            case .authorized, .provisional, .ephemeral: "Allowed"
            case .denied: "Not allowed"
            default: "Not asked yet"
            }
    }
}

/// One settings row: a title over a grey caption on the left, its control on the right.
private struct SettingsRow<Trailing: View>: View {
    let name: String
    let title: String
    let caption: String
    @ViewBuilder let trailing: Trailing

    var body: some View {
        HStack(alignment: .top, spacing: Theme.Space.md) {
            VStack(alignment: .leading, spacing: Theme.Space.xxs) {
                Text(verbatim: title)
                    .font(Theme.Font.body)
                    .foregroundStyle(Theme.Palette.textStrong)
                    .accessibilityIdentifier("settings-\(name)-title")
                Text(verbatim: caption)
                    .font(Theme.Font.meta)
                    .foregroundStyle(Theme.Palette.mutedStrong)
                    .accessibilityIdentifier("settings-\(name)-caption")
            }
            Spacer(minLength: Theme.Space.md)
            trailing
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("settings-\(name)-row")
    }
}
