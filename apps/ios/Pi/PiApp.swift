import SwiftUI

@main
struct PiApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var core: CoreShell
    @StateObject private var network: NetworkReporter

    init() {
        #if DEBUG
            if let text = ProcessInfo.processInfo.environment["PI_TEST_LEGACY_PAIRING"] {
                if let data = Data(base64Encoded: text), !data.isEmpty {
                    Keychain.saveLegacy([UInt8](data))
                } else {
                    Keychain.delete()
                }
            }
            if let text = ProcessInfo.processInfo.environment["PI_TEST_WAITING_MESSAGES"] {
                if text.isEmpty {
                    _ = WaitingKeychain.perform(.delete)
                } else {
                    _ = WaitingKeychain.perform(.save(value: [UInt8](text.utf8)))
                }
            }
        #endif
        let shell = CoreShell.shared
        _core = StateObject(wrappedValue: shell)
        _network = StateObject(wrappedValue: NetworkReporter { shell.send(.networkChanged) })
    }

    var body: some Scene {
        let (core, network) = (core, network)
        WindowGroup { @Sendable in
            PiWindow(core: core, network: network)
        }
    }
}
