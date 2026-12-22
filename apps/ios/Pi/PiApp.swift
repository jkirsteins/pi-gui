import SwiftUI

@main
struct PiApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var core: CoreShell
    @StateObject private var network: NetworkReporter

    init() {
        let shell = CoreShell()
        _core = StateObject(wrappedValue: shell)
        _network = StateObject(wrappedValue: NetworkReporter { shell.send(.networkChanged) })
    }

    var body: some Scene {
        let (core, network, delegate) = (core, network, delegate)
        WindowGroup { @Sendable in
            PiWindow(core: core, network: network, delegate: delegate)
        }
    }
}
