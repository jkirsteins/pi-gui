import SwiftUI

struct PiWindow: View {
    let core: CoreShell
    let network: NetworkReporter
    @Environment(\.scenePhase) private var phase

    nonisolated init(core: CoreShell, network: NetworkReporter) {
        self.core = core
        self.network = network
    }

    var body: some View {
        #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("--record-app-attest") {
                AppAttestRecorderView()
            } else {
                root
            }
        #else
            root
        #endif
    }

    private var root: some View {
        RootView(core: core, network: network)
            .onChange(of: phase) { _, new in
                if new == .active { core.send(.foreground) }
            }
    }
}
