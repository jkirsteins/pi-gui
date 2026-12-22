import Foundation
import Security

enum Keychain {
    /// The keychain group the app shares with its notification extension.
    private static let group = Bundle.main.object(forInfoDictionaryKey: "PiKeychainGroup") as? String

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
        if let group, item[kSecAttrAccessGroup as String] as? String != group { save(bytes) }
        return bytes
    }

    static func save(_ value: [UInt8]) {
        delete()
        add(value, group: group)
    }

    static func delete() {
        SecItemDelete(query as CFDictionary)
    }

    private static func add(_ value: [UInt8], group: String?) {
        var add = query
        add[kSecValueData as String] = Data(value)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        if let group { add[kSecAttrAccessGroup as String] = group }
        SecItemAdd(add as CFDictionary, nil)
    }

    #if DEBUG
        /// Saves where builds without the shared group saved: the app's own group.
        static func saveLegacy(_ value: [UInt8]) {
            delete()
            add(value, group: group.map { String($0.dropLast(".shared".count)) })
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
