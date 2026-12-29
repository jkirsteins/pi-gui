import Foundation
import PiRemoteTypes
import Security

/// The core's waiting messages, in an entry of their own that no query of `Keychain` can match.
@MainActor
enum WaitingKeychain {
    /// The app's own keychain group: the shared group without its suffix, so the extension cannot read it.
    private static let group: String? = {
        #if DEBUG
            if let override = ProcessInfo.processInfo.environment["PI_TEST_WAITING_GROUP"] { return override }
        #endif
        let shared = Bundle.main.object(forInfoDictionaryKey: "PiKeychainGroup") as? String
        return shared.map { String($0.dropLast(".shared".count)) }
    }()

    private static var entry: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "me.kirsteins.pi.waiting",
            kSecAttrAccount as String: "messages",
        ]
    }

    private static var query: [String: Any] {
        var query = entry
        if let group { query[kSecAttrAccessGroup as String] = group }
        return query
    }

    static func perform(_ operation: WaitingStoreOperation) -> WaitingStoreOutput {
        let output: WaitingStoreOutput
        let name: String
        switch operation {
        case .load: (name, output) = ("load", load())
        case .save(let value): (name, output) = ("save", save(value))
        case .delete: (name, output) = ("delete", delete())
        }
        #if DEBUG
            let answer = "\(name) \(describe(output))"
            if let index = answers.firstIndex(where: { $0.hasPrefix(name) }) {
                answers[index] = answer
            } else {
                answers.append(answer)
            }
        #endif
        return output
    }

    private static func load() -> WaitingStoreOutput {
        var read = query
        read[kSecReturnData as String] = true
        read[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        let status = SecItemCopyMatching(read as CFDictionary, &out)
        if status == errSecItemNotFound { return .loaded(value: nil) }
        guard status == errSecSuccess, let data = out as? Data else { return .failed }
        return .loaded(value: [UInt8](data))
    }

    /// Updates in place, so there is no moment without the old or the new value.
    private static func save(_ value: [UInt8]) -> WaitingStoreOutput {
        let changes = [kSecValueData as String: Data(value)]
        var status = SecItemUpdate(query as CFDictionary, changes as CFDictionary)
        if status == errSecItemNotFound {
            var add = query
            add[kSecValueData as String] = Data(value)
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            status = SecItemAdd(add as CFDictionary, nil)
        }
        return status == errSecSuccess ? .done : .failed
    }

    private static func delete() -> WaitingStoreOutput {
        let status = SecItemDelete(query as CFDictionary)
        return status == errSecSuccess || status == errSecItemNotFound ? .done : .failed
    }

    #if DEBUG
        /// The latest answer of each operation of this launch.
        private(set) static var answers: [String] = []

        private static func describe(_ output: WaitingStoreOutput) -> String {
            switch output {
            case .loaded(let value): value == nil ? "no value" : "value"
            case .done: "done"
            case .failed: "failed"
            }
        }

        /// The group, accessibility class and creation date of the entry in any group, or nil.
        static func debugEntry() -> String? {
            var read = entry
            read[kSecReturnAttributes as String] = true
            read[kSecMatchLimit as String] = kSecMatchLimitOne
            var out: CFTypeRef?
            guard SecItemCopyMatching(read as CFDictionary, &out) == errSecSuccess,
                let item = out as? [String: Any],
                let group = item[kSecAttrAccessGroup as String] as? String,
                let accessible = item[kSecAttrAccessible as String] as? String,
                let created = item[kSecAttrCreationDate as String] as? Date
            else { return nil }
            let expected = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String
            let name = accessible == expected ? "after first unlock, this device only" : accessible
            return "\(group) | \(name) | \(created.timeIntervalSinceReferenceDate)"
        }
    #endif
}
