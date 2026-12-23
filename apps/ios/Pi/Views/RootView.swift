import PiRemoteTypes
import SwiftUI

struct RootView: View {
    @ObservedObject var core: CoreShell
    let network: NetworkReporter
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @State private var columns: NavigationSplitViewVisibility = .all
    @State private var sweeper = NotificationSweeper(center: SystemDeliveredNotifications())
    @State private var push = PushRegistrar(
        center: SystemPushCenter(), environment: ProcessInfo.processInfo.environment)

    var body: some View {
        content
            .environmentObject(core)
            .tint(Theme.Palette.accent)
            .onAppear { core.send(.appearance(dark: colorScheme == .dark)) }
            .onChange(of: colorScheme) { _, scheme in core.send(.appearance(dark: scheme == .dark)) }
            .task(id: PushKey(screen: core.view.screen, connection: core.view.connection)) {
                await push.viewChanged(screen: core.view.screen, connection: core.view.connection)
            }
            .task(id: core.view.waitingThreads) {
                if let waiting = core.view.waitingThreads { await sweeper.sweep(waiting: waiting) }
            }
    }

    private var banner: some View {
        VStack(spacing: 0) {
            BannerBar(banner: core.view.banner)
            seams
        }
    }

    @ViewBuilder
    private var seams: some View {
        #if DEBUG
            if ProcessInfo.processInfo.environment["PI_TEST_SEAMS"] == "1" {
                Button("Simulate network change") { network.pathUpdated() }
                    .font(Theme.Font.badge)
                    .accessibilityIdentifier("test-network-change")
                TimelineView(.periodic(from: .now, by: 1)) { _ in
                    Text(verbatim: Keychain.storedGroup() ?? "none")
                        .font(Theme.Font.badge)
                        .accessibilityIdentifier("test-pairing-group")
                }
            }
        #endif
    }

    @ViewBuilder
    private var content: some View {
        switch core.view.screen {
        case .starting:
            ProgressView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Theme.Palette.main)
        case .pairing(let busy):
            PairView(core: core, busy: busy)
                .safeAreaInset(edge: .top, spacing: 0) { banner }
        case .threads:
            let layout = RootLayout(
                horizontalSizeClass: horizontalSizeClass, isPad: UIDevice.current.userInterfaceIdiom == .pad)
            switch layout {
            case .split: split
            case .stack: stack
            }
        }
    }

    private var stack: some View {
        NavigationStack {
            ThreadListView(core: core)
                .safeAreaInset(edge: .top, spacing: 0) { banner }
                .navigationTitle("Threads")
                .navigationBarTitleDisplayMode(.inline)
                .navigationDestination(
                    isPresented: Binding(
                        get: { core.view.thread != nil },
                        set: { if !$0 { core.send(.closeThread) } }
                    )
                ) {
                    if let thread = core.view.thread {
                        VStack(spacing: 0) {
                            banner
                            ThreadScreen(core: core, thread: thread)
                        }
                        .background(Theme.Palette.main)
                    }
                }
        }
    }

    private var split: some View {
        NavigationSplitView(columnVisibility: $columns) {
            ThreadListView(core: core)
                .navigationTitle("Threads")
                .navigationBarTitleDisplayMode(.inline)
        } detail: {
            VStack(spacing: 0) {
                banner
                if let thread = core.view.thread {
                    ThreadScreen(core: core, thread: thread)
                        .id(thread.id)
                } else {
                    ContentUnavailableView("Select a thread", systemImage: "bubble.left.and.text.bubble.right")
                }
            }
            .background(Theme.Palette.main)
        }
        .navigationSplitViewStyle(.balanced)
    }
}

/// What the push registrar watches: the screen and the connection.
private struct PushKey: Equatable {
    let screen: ScreenView
    let connection: ConnectionView
}
