import Network
import SwiftUI

@MainActor
final class NetworkReporter: ObservableObject {
    private let monitor = NWPathMonitor()
    private let send: @MainActor () -> Void
    private var updates = 0

    init(send: @escaping @MainActor () -> Void) {
        self.send = send
        monitor.pathUpdateHandler = { [weak self] _ in
            Task { @MainActor in self?.pathUpdated() }
        }
        monitor.start(queue: DispatchQueue(label: "me.kirsteins.pi.network"))
    }

    // The monitor reports the current path once at start; only later updates are changes.
    func pathUpdated() {
        updates += 1
        if updates > 1 { send() }
    }
}
