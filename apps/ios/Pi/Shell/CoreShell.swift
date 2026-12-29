import Foundation
import PiRemoteCore
import PiRemoteTypes
import Security
import SwiftUI
import UIKit

@MainActor
final class CoreShell: ObservableObject {
    static let shared = CoreShell()

    @Published private(set) var view: ViewModel
    @Published private(set) var imageVersion = 0
    /// Counts notification taps that open a thread, so the root view can select Threads every time.
    @Published private(set) var threadOpens = 0
    private let core = CoreFfi()
    private let images: NSCache<NSString, UIImage> = {
        let cache = NSCache<NSString, UIImage>()
        cache.totalCostLimit = 64 * 1024 * 1024
        return cache
    }()
    private var broken: Set<String> = []
    private var answerWaiters: [String: @MainActor (String?) -> Void] = [:]
    private var signInPage: SignInPage?
    private lazy var publisher = ViewPublisher<ViewModel>(
        decode: { try? ViewModel.bincodeDeserialize(input: $0) },
        apply: { [weak self] in self?.view = $0 }
    )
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
        handle(core.update(data: Data(bytes)), origin: .send)
        if PushRouting.opensThread(event) { threadOpens += 1 }
    }

    /// Answers a card chosen on a notification; `done` gets the error, or nil when the desktop took the answer.
    func answerFromNotification(
        id: String, thread: String, card: String, option: UInt32, done: @escaping @MainActor (String?) -> Void
    ) {
        answerWaiters[id] = done
        send(.notificationAnswer(id: id, thread: thread, card: card, option: option))
    }

    func image(_ key: String) -> UIImage? {
        images.object(forKey: key as NSString)
    }

    func isBroken(_ key: String) -> Bool {
        broken.contains(key)
    }

    private func resolve(_ id: UInt32, _ bytes: [UInt8]) {
        handle(core.resolve(id: id, data: Data(bytes)), origin: .resolve)
    }

    private func handle(_ data: Data, origin: RenderOrigin) {
        guard let requests = try? Requests.bincodeDeserialize(input: [UInt8](data)).value else { return }
        for request in requests {
            perform(request.effect, id: request.id, origin: origin)
        }
    }

    private func perform(_ effect: Effect, id: UInt32, origin: RenderOrigin) {
        switch effect {
        case .render:
            publisher.publish([UInt8](core.view()), origin: origin)
        case .timer(let operation):
            Task {
                try? await Task.sleep(for: .milliseconds(operation.ms))
                resolve(id, [])
            }
        case .random(let operation):
            resolveRandom(operation, id: id)
        case .store, .waitingStore, .prefs:
            performStorage(effect, id: id)
        case .socket(let operation):
            sockets.perform(operation, request: id)
        case .image(let operation):
            store(operation)
        case .notificationOutcome(let outcome):
            answerWaiters.removeValue(forKey: outcome.id)?(outcome.error)
        case .signInPage(let operation):
            showSignInPage(operation, id: id)
        case .attest(let operation):
            Task {
                let output = await AppAttest.perform(operation)
                if let bytes = try? output.bincodeSerialize() { resolve(id, bytes) }
            }
        }
    }

    private func performStorage(_ effect: Effect, id: UInt32) {
        switch effect {
        case .store(let operation):
            answer(id) { try storeOutput(for: operation).bincodeSerialize() }
        case .waitingStore(let operation):
            answer(id) { try WaitingKeychain.perform(operation).bincodeSerialize() }
        case .prefs(let operation):
            answer(id) { try prefsOutput(for: operation).bincodeSerialize() }
        default:
            break
        }
    }

    private func showSignInPage(_ operation: SignInPageOperation, id: UInt32) {
        signInPage?.close()
        signInPage = nil
        guard case .open(let url, let redirect) = operation else { return }
        let page = SignInPage()
        signInPage = page
        page.open(url: url, redirect: redirect) { [weak self] output in
            // Later, so that a page closed while an effect runs does not call back into the core from there.
            Task {
                if let bytes = try? output.bincodeSerialize() { self?.resolve(id, bytes) }
            }
        }
    }

    private func answer(_ id: UInt32, _ encode: () throws -> [UInt8]) {
        if let bytes = try? encode() { resolve(id, bytes) }
    }

    private func resolveRandom(_ operation: RandomOperation, id: UInt32) {
        var bytes = [UInt8](repeating: 0, count: Int(operation.len))
        guard SecureRandom.fill(&bytes) == errSecSuccess else {
            resolve(id, [UInt8](repeating: 0, count: 8))
            return
        }
        var length = UInt64(bytes.count).littleEndian
        let prefix = withUnsafeBytes(of: &length) { [UInt8]($0) }
        resolve(id, prefix + bytes)
    }

    private func store(_ operation: ImageOperation) {
        if let image = UIImage(data: Data(operation.bytes)) {
            images.setObject(image, forKey: operation.key as NSString, cost: operation.bytes.count)
            broken.remove(operation.key)
        } else {
            broken.insert(operation.key)
        }
        imageVersion += 1
    }

    private func prefsOutput(for operation: PrefsOperation) -> PrefsOutput {
        switch operation {
        case .load:
            return .loaded(value: UserDefaults.standard.data(forKey: "pi.prefs").map { [UInt8]($0) })
        case .save(let value):
            UserDefaults.standard.set(Data(value), forKey: "pi.prefs")
            return .done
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
