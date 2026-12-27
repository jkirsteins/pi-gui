import Foundation

/// Where a render request came from.
enum RenderOrigin {
    /// The shell's own `send` of a user event.
    case send
    /// A `resolve` of an effect answer: a socket frame, a timer or a storage answer.
    case resolve
}

/// Decodes views off the main thread and applies them on the main actor; a newer view always wins.
@MainActor
final class ViewPublisher<Value: SendableMetatype> {
    private var issued: UInt64 = 0
    private var applied: UInt64 = 0
    private let decode: @Sendable ([UInt8]) -> Value?
    private let apply: @MainActor (Value) -> Void

    init(decode: @escaping @Sendable ([UInt8]) -> Value?, apply: @escaping @MainActor (Value) -> Void) {
        self.decode = decode
        self.apply = apply
    }

    /// `.resolve` decodes off the main thread and drops the result when a newer view was applied first.
    /// `.send` decodes and applies at once, so the user's own action shows in the same main-actor turn.
    func publish(_ bytes: [UInt8], origin: RenderOrigin) {
        issued += 1
        let ticket = issued
        switch origin {
        case .send:
            finish(ticket, decode(bytes))
        case .resolve:
            let decode = decode
            Task.detached(priority: .userInitiated) { [weak self] in
                let value = decode(bytes)
                await self?.finish(ticket, value)
            }
        }
    }

    private func finish(_ ticket: UInt64, _ value: sending Value?) {
        guard ticket > applied, let value else { return }
        applied = ticket
        apply(value)
    }
}
