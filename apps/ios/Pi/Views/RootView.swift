import PiRemoteTypes
import SwiftUI

struct RootView: View {
    @ObservedObject var core: CoreShell
    let network: NetworkReporter

    var body: some View {
        content
            .safeAreaInset(edge: .top, spacing: 0) {
                VStack(spacing: 0) {
                    BannerBar(banner: core.view.banner)
                    seams
                }
            }
    }

    @ViewBuilder
    private var seams: some View {
        #if DEBUG
            if ProcessInfo.processInfo.environment["PI_TEST_SEAMS"] == "1" {
                Button("Simulate network change") { network.pathUpdated() }
                    .font(.caption2)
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
        case .pairing(let busy):
            PairView(core: core, busy: busy)
        case .threads:
            NavigationStack {
                ThreadListView(core: core)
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
                        }
                    }
            }
        }
    }
}
