import PiRemoteTypes
import SwiftUI

struct RootView: View {
    @ObservedObject var core: CoreShell
    let network: NetworkReporter

    var body: some View {
        content
            .tint(Theme.Palette.accent)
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
                            ThreadScreen(core: core, thread: thread)
                                .safeAreaInset(edge: .top, spacing: 0) { banner }
                        }
                    }
            }
        }
    }
}
