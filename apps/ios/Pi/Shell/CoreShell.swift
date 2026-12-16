import Foundation
import PiRemoteCore
import PiRemoteTypes
import Security
import SwiftUI

@MainActor
final class CoreShell: ObservableObject {
    @Published private(set) var view: ViewModel
    private let core = CoreFfi()
    private lazy var sockets = Sockets { [weak self] request, event in
        guard let bytes = try? event.bincodeSerialize() else { return }
        self?.resolve(request, bytes)
    }

    init() {
        guard let first = try? ViewModel.bincodeDeserialize(input: [UInt8](core.view())) else {
            fatalError("The core's first view did not decode. The app and the core come from different builds.")
        }
        view = first
    }

    func send(_ event: Event) {
        guard let bytes = try? event.bincodeSerialize() else { return }
        handle(core.update(data: Data(bytes)))
    }

    private func resolve(_ id: UInt32, _ bytes: [UInt8]) {
        handle(core.resolve(id: id, data: Data(bytes)))
    }

    private func handle(_ data: Data) {
        guard let requests = try? Requests.bincodeDeserialize(input: [UInt8](data)).value else { return }
        for request in requests {
            perform(request.effect, id: request.id)
        }
    }

    private func perform(_ effect: Effect, id: UInt32) {
        switch effect {
        case .render:
            if let model = try? ViewModel.bincodeDeserialize(input: [UInt8](core.view())) {
                view = model
            }
        case .timer(let operation):
            Task {
                try? await Task.sleep(for: .milliseconds(operation.ms))
                resolve(id, [])
            }
        case .random(let operation):
            var bytes = [UInt8](repeating: 0, count: Int(operation.len))
            guard SecureRandom.fill(&bytes) == errSecSuccess else {
                resolve(id, [UInt8](repeating: 0, count: 8))
                return
            }
            var length = UInt64(bytes.count).littleEndian
            let prefix = withUnsafeBytes(of: &length) { [UInt8]($0) }
            resolve(id, prefix + bytes)
        case .store(let operation):
            if let bytes = try? storeOutput(for: operation).bincodeSerialize() { resolve(id, bytes) }
        case .socket(let operation):
            sockets.perform(operation, request: id)
        case .attest(let operation):
            Task {
                let output = await AppAttest.perform(operation)
                if let bytes = try? output.bincodeSerialize() { resolve(id, bytes) }
            }
        }
    }

    private func storeOutput(for operation: StoreOperation) -> StoreOutput {
        switch operation {
        case .load:
            return .loaded(value: Keychain.load())
        case .save(let value):
            Keychain.save(value)
            return .done
        case .delete:
            Keychain.delete()
            return .done
        }
    }
}
