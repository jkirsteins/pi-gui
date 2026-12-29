import CryptoKit
import Foundation
import Security

enum Keychain {
    /// The keychain group the app shares with its notification extension.
    private static let infoGroup = Bundle.main.object(forInfoDictionaryKey: "PiKeychainGroup") as? String

    private static let group: String? = {
        #if DEBUG
            if let override = ProcessInfo.processInfo.environment["PI_TEST_KEYCHAIN_GROUP"] { return override }
        #endif
        return infoGroup
    }()

    private static var query: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "me.kirsteins.pi.remote",
            kSecAttrAccount as String: "credentials",
        ]
    }

    /// Loads the pairing from any group of the app. A pairing outside the shared group moves into it.
    static func load() -> [UInt8]? {
        var read = query
        read[kSecReturnData as String] = true
        read[kSecReturnAttributes as String] = true
        read[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(read as CFDictionary, &out) == errSecSuccess,
            let item = out as? [String: Any], let data = item[kSecValueData as String] as? Data
        else { return nil }
        let bytes = [UInt8](data)
        if let group, let current = item[kSecAttrAccessGroup as String] as? String, current != group {
            move(bytes, from: current)
        }
        return bytes
    }

    static func save(_ value: [UInt8]) {
        delete()
        add(value, group: group)
    }

    static func delete() {
        SecItemDelete(query as CFDictionary)
    }

    /// Adds the shared copy first and deletes the old one only after that worked, so a failure keeps the pairing.
    private static func move(_ value: [UInt8], from oldGroup: String) {
        let status = add(value, group: group)
        guard status == errSecSuccess || status == errSecDuplicateItem else { return }
        var old = query
        old[kSecAttrAccessGroup as String] = oldGroup
        SecItemDelete(old as CFDictionary)
    }

    @discardableResult
    private static func add(_ value: [UInt8], group: String?) -> OSStatus {
        var add = query
        add[kSecValueData as String] = Data(value)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        if let group { add[kSecAttrAccessGroup as String] = group }
        return SecItemAdd(add as CFDictionary, nil)
    }

    #if DEBUG
        /// Saves where builds without the shared group saved: the app's own group.
        static func saveLegacy(_ value: [UInt8]) {
            delete()
            add(value, group: infoGroup.map { String($0.dropLast(".shared".count)) })
        }

        /// The group, modification date and SHA-256 of the pairing entry, or nil.
        static func debugEntry() -> String? {
            var read = query
            read[kSecReturnData as String] = true
            read[kSecReturnAttributes as String] = true
            read[kSecMatchLimit as String] = kSecMatchLimitOne
            var out: CFTypeRef?
            guard SecItemCopyMatching(read as CFDictionary, &out) == errSecSuccess,
                let item = out as? [String: Any], let data = item[kSecValueData as String] as? Data,
                let group = item[kSecAttrAccessGroup as String] as? String,
                let modified = item[kSecAttrModificationDate as String] as? Date
            else { return nil }
            let hash = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
            return "\(group) | \(modified.timeIntervalSinceReferenceDate) | \(hash)"
        }

        /// The keychain group of the stored pairing, or nil.
        static func storedGroup() -> String? {
            var read = query
            read[kSecReturnAttributes as String] = true
            read[kSecMatchLimit as String] = kSecMatchLimitOne
            var out: CFTypeRef?
            guard SecItemCopyMatching(read as CFDictionary, &out) == errSecSuccess,
                let item = out as? [String: Any]
            else { return nil }
            return item[kSecAttrAccessGroup as String] as? String
        }
    #endif
}
