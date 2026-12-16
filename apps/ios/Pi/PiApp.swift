import SwiftUI

@main
struct PiApp: App {
    @StateObject private var core: CoreShell
    @StateObject private var network: NetworkReporter
    @Environment(\.scenePhase) private var phase

    init() {
        let shell = CoreShell()
        _core = StateObject(wrappedValue: shell)
        _network = StateObject(wrappedValue: NetworkReporter { shell.send(.networkChanged) })
    }

    var body: some Scene {
        WindowGroup {
            RootView(core: core, network: network)
                .onAppear { core.send(.start) }
                .onChange(of: phase) { _, new in
                    if new == .active { core.send(.foreground) }
                }
        }
    }
}
