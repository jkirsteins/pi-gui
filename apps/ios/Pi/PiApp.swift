import SwiftUI

@main
struct PiApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var core: CoreShell
    @State private var network: NetworkReporter
    @Environment(\.scenePhase) private var phase

    init() {
        #if DEBUG
            if let text = ProcessInfo.processInfo.environment["PI_TEST_LEGACY_PAIRING"] {
                if let data = Data(base64Encoded: text), !data.isEmpty {
                    Keychain.saveLegacy([UInt8](data))
                } else {
                    Keychain.delete()
                }
            }
        #endif
        let shell = CoreShell()
        _core = State(initialValue: shell)
        _network = State(initialValue: NetworkReporter { shell.send(.networkChanged) })
    }

    private var root: some View {
        RootView(core: core, network: network)
            .onAppear {
                core.send(.start)
                delegate.attach(core)
            }
            .onChange(of: phase) { _, new in
                if new == .active { core.send(.foreground) }
            }
    }

    var body: some Scene {
        WindowGroup {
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
    }
}
