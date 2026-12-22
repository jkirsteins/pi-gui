import SwiftUI

@main
struct PiApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var core: CoreShell
    @StateObject private var network: NetworkReporter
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
        _core = StateObject(wrappedValue: shell)
        _network = StateObject(wrappedValue: NetworkReporter { shell.send(.networkChanged) })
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
