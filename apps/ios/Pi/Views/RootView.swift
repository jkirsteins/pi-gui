import PiRemoteTypes
import SwiftUI

struct RootView: View {
    @ObservedObject var core: CoreShell
    let network: NetworkReporter
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @State private var columns: NavigationSplitViewVisibility = .all
    @State private var tab: RootTab = .threads
    @State private var composing = false
    @State private var sweeper = NotificationSweeper(center: SystemDeliveredNotifications())
    @State private var push = PushRegistrar(
        center: SystemPushCenter(), environment: ProcessInfo.processInfo.environment)

    var body: some View {
        content
            .environmentObject(core)
            .tint(Theme.Palette.accent)
            .onAppear { core.send(.appearance(dark: colorScheme == .dark)) }
            .onChange(of: colorScheme) { _, scheme in core.send(.appearance(dark: scheme == .dark)) }
            .task(id: PushKey(screen: core.view.screen)) {
                await push.viewChanged(screen: core.view.screen)
            }
            .task(id: SweepKey(settled: core.view.settledThreads, active: scenePhase == .active)) {
                if scenePhase == .active, let settled = core.view.settledThreads {
                    await sweeper.dismiss(threads: settled)
                }
            }
    }

    private var shownBanner: BannerView { core.view.banner }

    private var banner: some View {
        VStack(spacing: 0) {
            BannerBar(banner: shownBanner)
            seams
        }
    }

    private var listSeams: some View {
        VStack(spacing: 0) {
            seams
            storedEntries
        }
    }

    @ViewBuilder
    private var seams: some View {
        #if DEBUG
            if ProcessInfo.processInfo.environment["PI_TEST_SEAMS"] == "1" {
                Button("Simulate network change") { network.pathUpdated() }
                    .font(Theme.Font.badge)
                    .minTouchTarget()
                    .accessibilityIdentifier("test-network-change")
                TimelineView(.periodic(from: .now, by: 1)) { _ in
                    Text(verbatim: Keychain.storedGroup() ?? "none")
                        .font(Theme.Font.badge)
                        .accessibilityIdentifier("test-pairing-group")
                }
                let environment = ProcessInfo.processInfo.environment
                if let url = environment["PI_TEST_SIGN_IN_URL"],
                    let redirect = environment["PI_TEST_SIGN_IN_REDIRECT"]
                {
                    SignInSeam(url: url, redirect: redirect)
                }
            }
        #endif
    }

    /// What the keychain holds, for the pairing tests. Shown on the list only, so it covers no transcript.
    @ViewBuilder
    private var storedEntries: some View {
        #if DEBUG
            if ProcessInfo.processInfo.environment["PI_TEST_SEAMS"] == "1" {
                TimelineView(.periodic(from: .now, by: 1)) { _ in
                    let answers = WaitingKeychain.answers
                    entry(Keychain.debugEntry(), id: "test-pairing-entry")
                    entry(WaitingKeychain.debugEntry(), id: "test-waiting-entry")
                    entry(answers.isEmpty ? nil : answers.joined(separator: ", "), id: "test-waiting-store")
                }
            }
        #endif
    }

    #if DEBUG
        private func entry(_ value: String?, id: String) -> some View {
            Text(verbatim: value ?? "none")
                .font(Theme.Font.badge)
                .lineLimit(1)
                .accessibilityIdentifier(id)
        }
    #endif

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
            tabs
        }
    }

    private var backlogShown: Bool { core.view.backlogAvailable }

    private var tabSelection: Binding<RootTab> {
        Binding(
            get: { tab },
            set: { new in
                if new == .newThread {
                    core.send(.openNewThread(project: nil))
                    composing = true
                    return
                }
                if tab == .backlog && new != .backlog && core.view.backlog != nil {
                    core.send(.closeBacklog)
                }
                if new == .backlog && core.view.backlog == nil { core.send(.openBacklog) }
                if tab == .archive && new != .archive { core.send(.closeArchive) }
                if new == .archive { core.send(.openArchive) }
                tab = new
            })
    }

    private var tabs: some View {
        TabView(selection: tabSelection) {
            Tab("Threads", systemImage: "bubble.left.and.bubble.right", value: RootTab.threads) { threads }
                .accessibilityIdentifier("tab-threads")
            if backlogShown {
                Tab("Backlog", systemImage: "checklist", value: RootTab.backlog) { BacklogTab(core: core) }
                    .accessibilityIdentifier("tab-backlog")
            }
            Tab("Archive", systemImage: "archivebox", value: RootTab.archive) { ArchiveTab(core: core) }
                .accessibilityIdentifier("tab-archive")
            Tab("Settings", systemImage: "gear", value: RootTab.settings) {
                SettingsView(core: core, banner: shownBanner)
            }
            .accessibilityIdentifier("tab-settings")
            if core.view.newThread.available {
                Tab("New thread", systemImage: Theme.Icon.newThread, value: RootTab.newThread, role: .search) {
                    Color.clear
                }
                .accessibilityIdentifier("new-thread")
            }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        .tabViewStyle(.sidebarAdaptable)
        .onChange(of: backlogShown) { _, shown in
            if !shown && tab == .backlog { tab = .threads }
        }
        .onChange(of: core.threadOpens) {
            // A notification tap opens its thread, which only the Threads tab draws.
            if tab != .threads { tabSelection.wrappedValue = .threads }
        }
        .sheet(isPresented: $composing) {
            NewThreadSheet(core: core)
                .environmentObject(core)
        }
    }

    @ViewBuilder
    private var threads: some View {
        let layout = RootLayout(
            horizontalSizeClass: horizontalSizeClass, isPad: UIDevice.current.userInterfaceIdiom == .pad)
        switch layout {
        case .split: split
        case .stack: stack
        }
    }

    private var stack: some View {
        NavigationStack {
            ThreadListView(core: core, composing: $composing, detail: shownBanner.detail) { tab = .backlog }
                .safeAreaInset(edge: .top, spacing: 0) { listSeams }
                .navigationTitle("Threads")
                .navigationBarTitleDisplayMode(.large)
                .toolbar {
                    ToolbarItem(placement: .largeSubtitle) {
                        ListStatusText(banner: shownBanner, font: Theme.Font.bannerDetail)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    ToolbarItem(placement: .subtitle) {
                        ListStatusText(banner: shownBanner, font: Theme.Font.meta)
                    }
                }
                .navigationDestination(
                    isPresented: Binding(
                        get: { core.view.thread != nil },
                        set: { if !$0 { core.send(.closeThread) } }
                    )
                ) {
                    if let thread = core.view.thread {
                        ThreadScreen(core: core, thread: thread, header: banner)
                            .id(thread.id)
                            .toolbar(.hidden, for: .tabBar)
                            .background(Theme.Palette.main)
                    }
                }
        }
    }

    private var split: some View {
        NavigationSplitView(columnVisibility: $columns) {
            ThreadListView(core: core, composing: $composing) { tab = .backlog }
                .navigationTitle("Threads")
                .navigationBarTitleDisplayMode(.large)
        } detail: {
            if let thread = core.view.thread {
                ThreadScreen(core: core, thread: thread, header: banner)
                    .id(thread.id)
            } else {
                VStack(spacing: 0) {
                    banner
                    ContentUnavailableView("Select a thread", systemImage: "bubble.left.and.text.bubble.right")
                }
                .background(Theme.Palette.main)
            }
        }
        .navigationSplitViewStyle(.balanced)
    }
}

enum RootTab: Hashable { case threads, backlog, archive, settings, newThread }

#if DEBUG
    /// Opens the sign-in page without a desktop and shows every result it reports.
    private struct SignInSeam: View {
        let url: String
        let redirect: String
        @State private var page: SignInPage?
        @State private var results: [String] = []

        var body: some View {
            Button("Open sign-in page") {
                let page = SignInPage()
                self.page = page
                page.open(url: url, redirect: redirect) { output in
                    switch output {
                    case .caught(let redirect): results.append(redirect)
                    case .closed: results.append("closed")
                    case .failed: results.append("failed")
                    }
                }
            }
            .minTouchTarget()
            .accessibilityIdentifier("test-sign-in-open")
            Text(verbatim: results.isEmpty ? "none" : results.joined(separator: " "))
                .font(Theme.Font.badge)
                .accessibilityIdentifier("test-sign-in-result")
        }
    }
#endif

/// What the push registrar watches: the screen.
private struct PushKey: Equatable {
    let screen: ScreenView
}

/// What the notification sweep watches: the settled threads and whether the app is active.
private struct SweepKey: Hashable {
    let settled: [String]?
    let active: Bool
}
